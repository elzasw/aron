import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type OpenSeadragon from "openseadragon";

/** What OpenSeadragon opens: a DZI descriptor URL, or a plain image for pages without a pyramid. */
export type OsdSource = string | { type: "image"; url: string };

export interface OsdViewportHandle {
  zoomIn(): void;
  zoomOut(): void;
  home(): void;
  rotateBy(degrees: number): void;
}

/** How far the host's controls reach over the canvas from each side, in pixels. */
export interface ViewportMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_MARGINS: ViewportMargins = { top: 0, right: 0, bottom: 0, left: 0 };

/** Screen pixels one pixel of the scan may cover at the closest zoom. */
const MAX_ZOOM_PIXEL_RATIO = 4;

/** How far, in degrees, two fingers twist before a pinch turns the page. */
const PINCH_ROTATE_THRESHOLD = 10;

/** The direction, in degrees, of the line from one finger to the other. */
function lineAngle(first: OpenSeadragon.Point, second: OpenSeadragon.Point): number {
  return (Math.atan2(first.y - second.y, first.x - second.x) * 180) / Math.PI;
}

/** The turn from one direction to another, the short way: -180 to 180 degrees. */
function turnBetween(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180;
}

/** What the reader does on the canvas to move the view away from the fitted page. */
const READER_MOVES = [
  "canvas-drag",
  "canvas-scroll",
  "canvas-pinch",
  "canvas-key",
  "canvas-click",
  "canvas-double-click",
] as const;

interface OsdViewportProps {
  source: OsdSource;
  /** Accessible name of the canvas region - the current page's label. */
  label: string;
  /** Id of the visually hidden keyboard instructions. */
  describedBy?: string;
  /** The source could not be opened (missing tiles, unreachable server). */
  onOpenFailed?: () => void;
  /** The overview minimap in the canvas corner. */
  navigatorVisible?: boolean;
  /** Keep zoom and position when a new page opens (comparing the same spot across pages). */
  preserveViewport?: boolean;
  /**
   * The parts of the canvas the host's controls cover: the page is fitted into
   * the rest, and may still be moved under them. Pass the same object while the
   * values stay the same.
   */
  margins?: ViewportMargins;
}

/**
 * The one component that touches OpenSeadragon. Chrome-less on purpose: no OSD
 * buttons, no OSD image assets - every control is the toolbar's own Fluent
 * button driving this handle, which is what makes the viewer themable,
 * localized and accessible without fighting the library. The library itself is
 * imported lazily, so only readers who open a viewer download it.
 *
 * The container keeps OpenSeadragon's built-in keyboard navigation (arrows pan,
 * +/- zoom while it has focus) - panning must be keyboard-operable (WCAG 2.1.1)
 * and reimplementing it would duplicate the library.
 */
const OsdViewport = forwardRef<OsdViewportHandle, OsdViewportProps>(function OsdViewport(
  {
    source,
    label,
    describedBy,
    onOpenFailed,
    navigatorVisible = false,
    preserveViewport = false,
    margins = NO_MARGINS,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<OpenSeadragon.Viewer | null>(null);
  // the latest open request wins; an unmount or a page turn abandons older ones
  const openRequestRef = useRef(0);
  const onOpenFailedRef = useRef(onOpenFailed);
  onOpenFailedRef.current = onOpenFailed;
  // A host may build an equal source object on every render - dragging a
  // splitter beside the viewer re-renders it many times a second. Opening blanks
  // the canvas and loads the image again, so only a different image is opened.
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const sourceKey = typeof source === "string" ? source : source.url;

  // the navigator exists only when created with the viewer, so it is always
  // created and merely shown or hidden; the lock is a live viewer property.
  // The latest values live in a ref, because the viewer may only come into
  // existence after the effect that would have applied them.
  const viewSettingsRef = useRef({ navigatorVisible, preserveViewport });
  const applyViewSettings = () => {
    const viewer = viewerRef.current;
    if (viewer === null) {
      return;
    }
    // both are runtime viewer members the installed typings do not model
    (viewer as unknown as { preserveViewport: boolean }).preserveViewport =
      viewSettingsRef.current.preserveViewport;
    const navigatorElement = (viewer as unknown as { navigator?: { element?: HTMLElement } })
      .navigator?.element;
    if (navigatorElement !== undefined) {
      navigatorElement.style.display = viewSettingsRef.current.navigatorVisible ? "" : "none";
    }
  };
  useEffect(() => {
    viewSettingsRef.current = { navigatorVisible, preserveViewport };
    applyViewSettings();
  });

  // Fitted until the reader moves the view. While it stays fitted, a resized
  // viewer or changed margins fit the page again, so it stays centred in the
  // visible part rather than keeping a scale and place meant for another size.
  const fittedRef = useRef(true);
  const refitPendingRef = useRef(false);
  const marginsRef = useRef(margins);
  const applyMargins = () => {
    const viewer = viewerRef.current;
    if (viewer === null) {
      return;
    }
    viewer.viewport.setMargins(marginsRef.current);
    // the overview map keeps its corner of the visible part, beside the controls
    const navigatorElement = (viewer as unknown as { navigator?: { element?: HTMLElement } })
      .navigator?.element;
    if (navigatorElement !== undefined) {
      navigatorElement.style.marginLeft = `${marginsRef.current.left}px`;
      navigatorElement.style.marginBottom = `${marginsRef.current.bottom}px`;
    }
    if (fittedRef.current) {
      viewer.viewport.goHome(true);
    }
  };
  useEffect(() => {
    marginsRef.current = margins;
    applyMargins();
  }, [margins]);

  useEffect(() => {
    const request = ++openRequestRef.current;
    let cancelled = false;

    async function openSource() {
      const OpenSeadragon = (await import("openseadragon")).default;
      if (cancelled || containerRef.current === null) {
        return;
      }
      if (viewerRef.current === null) {
        const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
        // no preserveImageSizeOnResize: the panes around the viewer are resizable,
        // and the image must refit the canvas instead of keeping its old scale
        viewerRef.current = OpenSeadragon({
          element: containerRef.current,
          showNavigationControl: false,
          // created with the viewer, then shown or hidden by applyViewSettings;
          // bottom-left is where the old portal's readers know it
          showNavigator: true,
          navigatorPosition: "BOTTOM_LEFT",
          animationTime: reducedMotion ? 0 : undefined,
          // past the scan's own resolution - OpenSeadragon stops at 1.1 screen
          // pixels per image pixel, too soon to make out a faded hand
          maxZoomPixelRatio: MAX_ZOOM_PIXEL_RATIO,
          viewportMargins: marginsRef.current,
        });
        const viewer = viewerRef.current;
        viewer.addHandler("open-failed", () => onOpenFailedRef.current?.());
        // a new page opens fitted, unless the reader locked the view across pages
        viewer.addHandler("open", () => {
          if (!viewSettingsRef.current.preserveViewport) {
            fittedRef.current = true;
          }
        });
        for (const move of READER_MOVES) {
          viewer.addHandler(move, () => {
            fittedRef.current = false;
          });
        }
        // two fingers turn the page too, to any angle - but only once they
        // have twisted past the threshold since touching down, so an unsteady
        // pinch only zooms. OpenSeadragon's own pinchRotate has no threshold.
        let turningPinch: string | null = null;
        viewer.addHandler("canvas-pinch", (event) => {
          const pinch = event as OpenSeadragon.CanvasPinchEvent;
          const [first, second] = pinch.gesturePoints;
          const twoFingers = pinch.pointerType === "touch" && first !== undefined && second !== undefined;
          if (!twoFingers) {
            return;
          }
          const fingers = `${first.id}@${first.contactTime}:${second.id}@${second.contactTime}`;
          if (turningPinch !== fingers) {
            const twist = turnBetween(
              lineAngle(first.contactPos, second.contactPos),
              lineAngle(first.currentPos, second.currentPos),
            );
            if (Math.abs(twist) < PINCH_ROTATE_THRESHOLD) {
              return;
            }
            turningPinch = fingers;
          }
          // from here on the page follows the fingers, starting where it was
          const turn = turnBetween(
            lineAngle(first.lastPos, second.lastPos),
            lineAngle(first.currentPos, second.currentPos),
          );
          const pivot = viewer.viewport.pointFromPixel(pinch.center, true);
          viewer.viewport.rotateTo(viewer.viewport.getRotation(true) + turn, pivot, true);
        });
        // right after a resize OpenSeadragon restores its own scale and centre,
        // so the fit waits for the viewport change that follows
        viewer.addHandler("resize", () => {
          refitPendingRef.current = fittedRef.current;
        });
        viewer.addHandler("viewport-change", () => {
          if (refitPendingRef.current) {
            refitPendingRef.current = false;
            viewer.viewport.goHome(true);
          }
        });
        applyViewSettings();
        applyMargins();
      }
      if (openRequestRef.current === request) {
        // a descriptor URL string and an inline image source are legal at
        // runtime; the installed typings model neither
        viewerRef.current.open(sourceRef.current as unknown as OpenSeadragon.TileSourceSpecifier);
      }
    }

    void openSource();
    return () => {
      cancelled = true;
    };
  }, [sourceKey]);

  // one viewer per mounted component; destroying releases the canvas and handlers
  useEffect(
    () => () => {
      viewerRef.current?.destroy();
      viewerRef.current = null;
    },
    [],
  );

  useImperativeHandle(ref, () => ({
    zoomIn: () => {
      fittedRef.current = false;
      viewerRef.current?.viewport.zoomBy(1.5).applyConstraints();
    },
    zoomOut: () => {
      fittedRef.current = false;
      viewerRef.current?.viewport.zoomBy(1 / 1.5).applyConstraints();
    },
    home: () => {
      fittedRef.current = true;
      viewerRef.current?.viewport.goHome();
    },
    rotateBy: (degrees) => {
      const viewport = viewerRef.current?.viewport;
      viewport?.setRotation(viewport.getRotation() + degrees);
    },
  }));

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label={label}
      aria-describedby={describedBy}
      style={{ width: "100%", height: "100%" }}
    />
  );
});

export default OsdViewport;
