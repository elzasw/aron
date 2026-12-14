import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OsdViewport, { type ViewportMargins } from "./OsdViewport";

/** An OpenSeadragon fake that keeps its handlers, so a test can raise its events. */
interface FakeViewer {
  options: { viewportMargins?: ViewportMargins; maxZoomPixelRatio?: number };
  handlers: Map<string, Array<(payload?: unknown) => void>>;
  raise: (event: string, payload?: unknown) => void;
  viewport: {
    goHome: ReturnType<typeof vi.fn>;
    setMargins: ReturnType<typeof vi.fn>;
    rotateTo: ReturnType<typeof vi.fn>;
  };
}
const viewers: FakeViewer[] = [];
vi.mock("openseadragon", () => ({
  default: vi.fn((options: FakeViewer["options"]) => {
    const handlers = new Map<string, Array<(payload?: unknown) => void>>();
    const viewer = {
      options,
      handlers,
      raise: (event: string, payload?: unknown) =>
        handlers.get(event)?.forEach((handler) => handler(payload)),
      open: vi.fn(),
      destroy: vi.fn(),
      addHandler: (event: string, handler: (payload?: unknown) => void) => {
        handlers.set(event, [...(handlers.get(event) ?? []), handler]);
      },
      viewport: {
        goHome: vi.fn(),
        setMargins: vi.fn(),
        getRotation: vi.fn(() => 0),
        rotateTo: vi.fn(),
        pointFromPixel: vi.fn((point: unknown) => point),
      },
    };
    viewers.push(viewer);
    return viewer;
  }),
}));

const MARGINS: ViewportMargins = { top: 40, right: 0, bottom: 0, left: 130 };

async function renderedViewer(margins = MARGINS) {
  const view = render(<OsdViewport source="/page.dzi" label="Page 1" margins={margins} />);
  await waitFor(() => expect(viewers).toHaveLength(1));
  const viewer = viewers[0];
  viewer.viewport.goHome.mockClear();
  return { ...view, viewer };
}

describe("OsdViewport", () => {
  beforeEach(() => {
    viewers.length = 0;
  });

  it("fits the page into the part of the canvas the host's controls leave free", async () => {
    const { viewer } = await renderedViewer();
    expect(viewer.options.viewportMargins).toEqual(MARGINS);
  });

  it("zooms in past the scan's own resolution", async () => {
    const { viewer } = await renderedViewer();
    expect(viewer.options.maxZoomPixelRatio).toBeGreaterThan(1.1);
  });

  it("fits the page again after a resize while the reader has not moved it", async () => {
    const { viewer } = await renderedViewer();
    viewer.raise("resize");
    viewer.raise("viewport-change");
    expect(viewer.viewport.goHome).toHaveBeenCalledWith(true);
  });

  it("leaves a view the reader moved where it is when the viewer is resized", async () => {
    const { viewer } = await renderedViewer();
    viewer.raise("canvas-drag");
    viewer.raise("resize");
    viewer.raise("viewport-change");
    expect(viewer.viewport.goHome).not.toHaveBeenCalled();
  });

  it("turns the page with two fingers only once they twist past a threshold", async () => {
    const { viewer } = await renderedViewer();
    // two fingers on opposite sides of a circle, turning about its centre
    const at = (degrees: number) => ({
      x: 100 * Math.cos((degrees * Math.PI) / 180),
      y: 100 * Math.sin((degrees * Math.PI) / 180),
    });
    let contactTime = 1;
    const finger = (id: number, offset: number, last: number, current: number) => ({
      id,
      contactTime,
      contactPos: at(offset),
      lastPos: at(offset + last),
      currentPos: at(offset + current),
    });
    const pinch = (last: number, current: number) => ({
      pointerType: "touch",
      center: { x: 0, y: 0 },
      gesturePoints: [finger(1, 0, last, current), finger(2, 180, last, current)],
    });

    // a wobble while zooming
    viewer.raise("canvas-pinch", pinch(0, 5));
    expect(viewer.viewport.rotateTo).not.toHaveBeenCalled();

    // past the threshold the page follows from where it was, not by the
    // whole twist at once
    viewer.raise("canvas-pinch", pinch(5, 15));
    viewer.raise("canvas-pinch", pinch(15, 13));
    const turns = viewer.viewport.rotateTo.mock.calls.map(([degrees]) => degrees as number);
    expect(turns).toHaveLength(2);
    expect(turns[0]).toBeCloseTo(10);
    expect(turns[1]).toBeCloseTo(-2);

    // the next pinch starts locked again
    contactTime = 2;
    viewer.raise("canvas-pinch", pinch(0, 5));
    expect(viewer.viewport.rotateTo).toHaveBeenCalledTimes(2);
  });

  it("takes new margins and refits a page the reader has not moved", async () => {
    const { viewer, rerender } = await renderedViewer();
    const narrower: ViewportMargins = { ...MARGINS, left: 0 };
    rerender(<OsdViewport source="/page.dzi" label="Page 1" margins={narrower} />);
    expect(viewer.viewport.setMargins).toHaveBeenLastCalledWith(narrower);
    expect(viewer.viewport.goHome).toHaveBeenCalledWith(true);
  });
});
