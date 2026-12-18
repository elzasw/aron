import { act, fireEvent, screen, within } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApuType, type ApuDetail, type UiConfig } from "../api/generated";
import ApuPage from "../pages/ApuPage";
import { expectNoA11yViolations } from "../test/a11y";
import { renderWithProviders } from "../test/render";
import AppLayout from "./AppLayout";

const RECORD_NAME = "Vaclav Kucera reports on the sale of the estate";

/** A record two levels down its fund - the trail has something to show. */
const RECORD: ApuDetail = {
  uuid: "record",
  name: RECORD_NAME,
  apuType: ApuType.ArchDesc,
  childCount: 0,
  treePath: [
    { uuid: "fund", name: "Archive of the town of Pardubice", depth: 0, pos: 1, childCount: 3 },
    { uuid: "series", name: "III. Files", depth: 1, pos: 3, childCount: 1 },
    { uuid: "record", name: RECORD_NAME, depth: 2, pos: 1, childCount: 0 },
  ],
  parts: [],
  attachments: [],
  digitalObjects: [],
};

const config: UiConfig = {
  name: "Test portal",
  localizations: ["en"],
  menuItems: [],
  footerLinks: [],
  citations: [],
};

vi.mock("../api/client", () => ({
  logoUrl: "/api/v1/ui/logo",
  systemApi: { systemGetInfo: vi.fn(() => Promise.resolve({ name: "aron", version: "1.0" })) },
  uiApi: { uiGetConfig: vi.fn(() => Promise.resolve(config)) },
  apuApi: {
    apuGetDetail: vi.fn(() => Promise.resolve(RECORD)),
    apuGetTreeNodes: vi.fn(() => Promise.resolve([])),
  },
}));

function renderAt(path: string) {
  return renderWithProviders(
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="fund" element={<h1>Archival fonds</h1>} />
        <Route path="apu/:uuid" element={<ApuPage />} />
      </Route>
    </Routes>,
    { initialEntries: [path] },
  );
}

const trail = () => screen.getByRole("navigation", { name: "Breadcrumb" });
const trailLinks = () => within(trail()).getAllByRole("link").map((link) => link.textContent);

/** Pixels per character in the stand-in layout below. */
const CHARACTER = 8;

/**
 * jsdom has no layout, so the strip gets a stand-in: every character is
 * {@link CHARACTER} pixels wide and nothing is ever clipped - the trail is
 * crowded exactly when its text is wider than the strip.
 */
function stripWidth(width: number) {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    return this.tagName === "OL" ? width : (this.textContent ?? "").length * CHARACTER;
  });
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
    return (this.textContent ?? "").length * CHARACTER;
  });
}

async function hiddenLevels() {
  fireEvent.click(within(trail()).getByRole("button", { name: "Show hidden levels" }));
  const menu = await screen.findByRole("menu");
  return within(menu)
    .getAllByRole("menuitem")
    .map((item) => item.textContent);
}

describe("Breadcrumbs", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names the section the reader is in", () => {
    renderAt("/fund");
    expect(within(trail()).getByRole("link", { name: "Home" })).toBeInTheDocument();
    expect(within(trail()).getByText("Archival fonds")).toHaveAttribute("aria-current", "page");
  });

  // one location, one trail: the record's place in the archival description
  // continues the strip instead of repeating it inside the page
  it("shows the whole place of the record when the strip holds it", async () => {
    stripWidth(1000);
    renderAt("/apu/record");
    await screen.findByRole("heading", { level: 1, name: RECORD_NAME });

    expect(screen.getAllByRole("navigation", { name: "Breadcrumb" })).toHaveLength(1);
    expect(trailLinks()).toEqual([
      "Home",
      "Archival records",
      "Archive of the town of Pardubice",
      "III. Files",
    ]);
    expect(within(trail()).getByText(RECORD_NAME)).toHaveAttribute("aria-current", "page");
    expect(within(trail()).queryByRole("button")).not.toBeInTheDocument();
  });

  // the trail holds one line however deep the description is: the levels
  // furthest from the reader fold into the "⋯" menu first, one click away
  it("folds the furthest levels into a menu when the strip is narrower", async () => {
    stripWidth(600);
    renderAt("/apu/record");
    await screen.findByRole("heading", { level: 1, name: RECORD_NAME });

    expect(trailLinks()).toEqual(["Home", "III. Files"]);
    expect(within(trail()).getByText(RECORD_NAME)).toBeInTheDocument();
    expect(await hiddenLevels()).toEqual(["Archival records", "Archive of the town of Pardubice"]);
  });

  // where the reader stands matters most: the parent goes before the current
  // page gives up any of its width
  it("keeps the current page whole before any of its ancestors", async () => {
    stripWidth(450);
    renderAt("/apu/record");
    await screen.findByRole("heading", { level: 1, name: RECORD_NAME });

    expect(trailLinks()).toEqual(["Home"]);
    expect(within(trail()).getByText(RECORD_NAME)).toHaveAttribute("aria-current", "page");
    expect(await hiddenLevels()).toEqual([
      "Archival records",
      "Archive of the town of Pardubice",
      "III. Files",
    ]);
  });

  it("brings folded levels back when the strip widens", async () => {
    const observers: ResizeObserverCallback[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    stripWidth(450);
    renderAt("/apu/record");
    await screen.findByRole("heading", { level: 1, name: RECORD_NAME });
    expect(trailLinks()).toEqual(["Home"]);

    stripWidth(1000);
    act(() => observers.forEach((notify) => notify([], {} as ResizeObserver)));

    expect(trailLinks()).toEqual([
      "Home",
      "Archival records",
      "Archive of the town of Pardubice",
      "III. Files",
    ]);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderAt("/apu/record");
    await screen.findByRole("heading", { level: 1, name: RECORD_NAME });
    await expectNoA11yViolations(container);
  });
});
