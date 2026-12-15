import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apuApi } from "../api/client";
import { forgetTrees } from "../apu/apuTreeMemory";
import {
  ApuType,
  DetailItemKind,
  FileType,
  PartViewType,
  type ApuDetail,
  type TreeNode,
  type JsonItem,
  type RefItem,
  type TextItem,
} from "../api/generated";
import { expectNoA11yViolations } from "../test/a11y";
import { renderWithProviders } from "../test/render";
import { setViewport, setViewportWidth } from "../test/viewport";
import ApuPage from "./ApuPage";

vi.mock("openseadragon", () => ({
  default: vi.fn(() => ({
    open: vi.fn(),
    addHandler: vi.fn(),
    destroy: vi.fn(),
    viewport: {
      zoomBy: vi.fn(() => ({ applyConstraints: vi.fn() })),
      goHome: vi.fn(),
      getRotation: vi.fn(() => 0),
      setRotation: vi.fn(),
      setMargins: vi.fn(),
    },
  })),
}));

/** A record whose scan must be visible immediately - the old portal's principle. */
const DIGITIZED: ApuDetail = {
  uuid: "rec",
  name: "Privilegia",
  apuType: ApuType.Fund,
  childCount: 0,
  treePath: [{ uuid: "rec", name: "Privilegia", depth: 0, pos: 1, childCount: 0 }],
  parts: [],
  attachments: [],
  digitalObjects: [
    {
      uuid: "dao1",
      license: "CC-BY-4.0",
      footer: {
        license: [{ text: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" }],
      },
      files: [
        {
          id: "z1",
          fileType: FileType.Tile,
          position: 1,
          dziUrl: "/api/v1/daofile/z1/tiles/image.dzi",
        },
        { id: "t1", fileType: FileType.Thumbnail, position: 1, url: "/api/v1/daofile/t1" },
      ],
    },
  ],
};

const originator = (n: number): RefItem => ({
  code: "ORIGINATOR~REF",
  label: "Originator",
  kind: DetailItemKind.Ref,
  ref: { uuid: `orig-${n}`, name: `Originator ${n}` },
});

const text = (code: string, label: string, value: string): TextItem => ({
  code,
  label,
  kind: DetailItemKind.Text,
  value,
});

/** A fund with more originators than the description shows at first. */
const MANY_ORIGINATORS: ApuDetail = {
  ...DIGITIZED,
  uuid: "many",
  digitalObjects: [],
  parts: [
    {
      code: "PT_ORIGINATORS",
      label: "Originators",
      viewType: PartViewType.Standalone,
      items: Array.from({ length: 12 }, (_, i) => originator(i + 1)),
    },
    {
      code: "PT_TITLE",
      label: "Title",
      viewType: PartViewType.Grouped,
      items: [
        text("TITLE", "Title", "Town archive"),
        text("NOTE", "Note", "fragment"),
        originator(99),
      ],
    },
  ],
};

const jsonItem = (json: string): JsonItem => ({
  code: "EVIDENCE_UNIT",
  label: "Evidence unit",
  kind: DetailItemKind.Json,
  json,
});

/** The transfagent's "jsoncomponent" for a fund's evidence units, as it comes over the wire. */
const EVIDENCE_COLUMNS = [
  "Název",
  "Nezpracováno",
  "Zpracováno",
  "Inventarizováno",
  "Poškozeno",
  "Časový rozsah",
];
const EVIDENCE_TABLE = JSON.stringify({
  type: "table",
  data: {
    columns: EVIDENCE_COLUMNS.map((name) => ({ name })),
    rows: [
      ["kartony\r\nčást poškozena", "0", "12/3", "0", "2", "1900-1950"],
      ["fotografie", "5", "0", "0", "0", ""],
    ],
  },
});

/** A fund whose info part carries a structured value, once visible and once behind a summary. */
const FUND_INFO: ApuDetail = {
  ...DIGITIZED,
  uuid: "fund",
  digitalObjects: [],
  parts: [
    {
      code: "PT_FUND_INFO",
      label: "Fund info",
      viewType: PartViewType.Standalone,
      items: [text("FUND_LENGTH", "Length", "12 bm"), jsonItem(EVIDENCE_TABLE)],
    },
    {
      code: "PT_NOTE",
      label: "Note",
      viewType: PartViewType.Grouped,
      items: [text("NOTE", "Note", "fragment"), jsonItem(EVIDENCE_TABLE)],
    },
  ],
};

const UNKNOWN_JSON = '{"type":"chart","data":[]}';

const reference = (code: string, label: string, uuid: string, name: string): RefItem => ({
  code,
  label,
  kind: DetailItemKind.Ref,
  ref: { uuid, name },
});

/** A record in a fund: the server names the fund and its institution in a part of their own. */
const IN_FUND: ApuDetail = {
  ...DIGITIZED,
  uuid: "in-fund",
  name: "Church repairs",
  apuType: ApuType.ArchDesc,
  digitalObjects: [],
  parts: [
    {
      code: "PT~ARCH~DESC",
      label: "Description",
      viewType: PartViewType.Standalone,
      items: [text("UNIT~ID", "Reference code", "V/42"), text("STORAGE", "Storage", "box 33")],
    },
    {
      code: "PT~ARCH~DESC~FUND",
      label: "Fund",
      viewType: PartViewType.Standalone,
      items: [
        reference("FUND~REF", "Fund", "fund-1", "Parish office"),
        reference("FUND~INST~REF", "Institution", "inst-1", "District archive"),
      ],
    },
  ],
};

const detailByUuid: Record<string, ApuDetail> = {
  rec: DIGITIZED,
  plain: { ...DIGITIZED, uuid: "plain", digitalObjects: [] },
  many: MANY_ORIGINATORS,
  fund: FUND_INFO,
  "in-fund": IN_FUND,
  unknown: {
    ...DIGITIZED,
    uuid: "unknown",
    digitalObjects: [],
    parts: [
      {
        code: "PT_FUND_INFO",
        label: "Fund info",
        viewType: PartViewType.Standalone,
        items: [jsonItem(UNKNOWN_JSON)],
      },
    ],
  },
};

vi.mock("../api/client", () => ({
  apuApi: {
    apuGetDetail: vi.fn((request: { uuid: string }) =>
      Promise.resolve(detailByUuid[request.uuid]),
    ),
    apuGetTreeNodes: vi.fn(() => Promise.resolve([])),
  },
  // the page asks which record types this deployment can cite
  uiApi: { uiGetConfig: vi.fn(() => Promise.resolve({ citations: [] })) },
}));

function renderRecord(uuid: string) {
  return renderWithProviders(
    <Routes>
      <Route path="apu/:uuid" element={<ApuPage />} />
    </Routes>,
    { initialEntries: [`/apu/${uuid}`] },
  );
}

/** Shows the address's search part, for what a page writes there. */
function AddressProbe() {
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="address">{useLocation().search}</output>
      <button type="button" onClick={() => void navigate(-1)}>
        Browser back
      </button>
    </>
  );
}

describe("ApuPage with digital objects", () => {
  // wide and tall enough for all three panes; jsdom's default 1024px sits in
  // the medium band, where the description has no column of its own
  beforeEach(() => setViewport(1440, 900));

  it("embeds the viewer as the page's centerpiece, with a link to its own page", async () => {
    const { container } = renderRecord("rec");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    // the viewer is on the page immediately - toolbar and canvas region; a
    // single page has no page list
    screen.getByRole("toolbar", { name: "Viewer controls" });
    expect(screen.queryByRole("list", { name: "Page thumbnails" })).toBeNull();
    expect(screen.getByRole("application").getAttribute("aria-label")).toContain("Page 1");
    // the viewer's own page stays a link into the routed viewer
    const ownPage = screen.getByRole("link", { name: "Open on its own page" });
    expect(ownPage.getAttribute("href")).toBe("/apu/rec/dao/dao1?file=z1");
    // the attribution overlay carries the server-resolved license statement
    screen.getByRole("link", { name: "CC BY 4.0" });
    // the description column's width is the reader's, like the tree's
    screen.getByRole("separator", { name: "Width of the archival description column" });
    await expectNoA11yViolations(container);
  });

  it("folds the description column away and brings it back", async () => {
    const { container } = renderRecord("rec");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    fireEvent.click(screen.getByRole("button", { name: "Hide the archival description column" }));
    // folded: the pane is gone, the separator rests, a strip in its place
    expect(screen.queryByRole("separator", { name: "Width of the archival description column" }))
      .toBeNull();
    await expectNoA11yViolations(container);
    fireEvent.click(screen.getByRole("button", { name: "Show the archival description column" }));
    screen.getByRole("separator", { name: "Width of the archival description column" });
    expect(screen.queryByRole("button", { name: "Show the archival description column" }))
      .toBeNull();
  });

  it("keeps the description's column for a record without them, with nothing to fold", async () => {
    // folded on a record with a scan: without one, there is nothing to fold it for
    localStorage.setItem("aron.descriptionCollapsed", "true");
    try {
      const { container } = renderRecord("plain");
      await screen.findByRole("heading", { level: 1, name: "Privilegia" });
      expect(screen.queryByRole("toolbar")).toBeNull();
      expect(screen.queryByRole("application")).toBeNull();
      // as wide as beside a scan, and as adjustable
      screen.getByRole("separator", { name: "Width of the archival description column" });
      expect(
        screen.queryByRole("button", { name: "Hide the archival description column" }),
      ).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Show the archival description column" }),
      ).toBeNull();
      await expectNoA11yViolations(container);
    } finally {
      localStorage.removeItem("aron.descriptionCollapsed");
    }
  });

  it("keeps the scan on screen where three panes cannot fit: viewer above the description", async () => {
    // the medium band: the tree beside one right column, no third pane
    setViewportWidth(1024);
    const { container } = renderRecord("rec");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    // the viewer is still embedded...
    screen.getByRole("toolbar", { name: "Viewer controls" });
    // ...but the description is no column of its own: nothing to drag or fold
    expect(
      screen.queryByRole("separator", { name: "Width of the archival description column" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Hide the archival description column" }),
    ).toBeNull();
    // the embedded object is not offered a second time as a gallery link
    expect(screen.queryByRole("link", { name: "Open viewer: Digitised objects" })).toBeNull();
    await expectNoA11yViolations(container);
  });

  it("stacks on a short viewport however wide it is - a phone held sideways", async () => {
    setViewport(1440, 400);
    const { container } = renderRecord("rec");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    // the scan is a view of its own, picked from the bar, with no column
    // beside it to drag or fold
    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
    screen.getByRole("toolbar", { name: "Viewer controls" });
    expect(
      screen.queryByRole("separator", { name: "Width of the archival description column" }),
    ).toBeNull();
    await expectNoA11yViolations(container);
    // turned upright again (tall enough), the three panes are back
    act(() => setViewport(1440, 900));
    await screen.findByRole("separator", { name: "Width of the archival description column" });
  });

  it("shows ten values of one item code and the rest behind a toggle", async () => {
    const { container } = renderRecord("many");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    // one row for the whole code: the label once, not twelve times
    expect(screen.getAllByText("Originator")).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: /^Originator \d+$/ })).toHaveLength(10);
    const showAll = screen.getByRole("button", { name: "Show all (12)" });
    expect(showAll.getAttribute("aria-expanded")).toBe("false");
    await expectNoA11yViolations(container);
    fireEvent.click(showAll);
    expect(screen.getAllByRole("link", { name: /^Originator \d+$/ })).toHaveLength(12);
    screen.getByRole("link", { name: "Originator 12" });
    const hide = screen.getByRole("button", { name: "Hide" });
    expect(hide.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(hide);
    expect(screen.getAllByRole("link", { name: /^Originator \d+$/ })).toHaveLength(10);
  });

  it("keeps references out of a grouped part's summary and shows them expanded", async () => {
    renderRecord("many");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    const summary = screen.getByRole("button", { name: /Town archive fragment/ });
    expect(summary.textContent).not.toContain("Originator 99");
    expect(screen.queryByRole("link", { name: "Originator 99" })).toBeNull();
    fireEvent.click(summary);
    screen.getByRole("link", { name: "Originator 99" });
  });

  it("offers a fund's records among its actions, under a short label", async () => {
    detailByUuid.fund = {
      ...FUND_INFO,
      parts: [
        ...FUND_INFO.parts,
        {
          code: "PT_FUND_INFO",
          label: "Fund info",
          viewType: PartViewType.Standalone,
          items: [reference("ARCHDESC~ROOT~REF", "Records in the fonds", "root-1", "Parish office")],
        },
      ],
    };
    renderRecord("fund");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    expect(screen.getByRole("link", { name: "List of records" })).toHaveAttribute("href", "/apu/root-1");
    expect(screen.queryByText("Records in the fonds")).toBeNull();
    detailByUuid.fund = FUND_INFO;
  });

  it("lays a structured value out as a table and keeps it out of a summary", async () => {
    const { container } = renderRecord("fund");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    const table = screen.getByRole("table", { name: "Evidence unit" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(EVIDENCE_COLUMNS);
    // header row plus one row per evidence unit
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    within(table).getByRole("cell", { name: "12/3" });
    within(table).getByRole("cell", { name: "1900-1950" });
    // the grouped part's one-line summary leaves the table out, like references
    const summary = screen.getByRole("button", { name: /fragment/ });
    expect(summary.textContent).not.toContain("table");
    await expectNoA11yViolations(container);
  });

  it("names the record's fund and institution above its name, not among its parts", async () => {
    const { container } = renderRecord("in-fund");
    const heading = await screen.findByRole("heading", { level: 1, name: "Church repairs" });
    const fund = screen.getByRole("link", { name: "Parish office" });
    const institution = screen.getByRole("link", { name: "District archive" });
    expect(fund.getAttribute("href")).toBe("/apu/fund-1");
    expect(institution.getAttribute("href")).toBe("/apu/inst-1");
    // the server's labels say which is which
    expect(fund).toHaveAccessibleDescription("Fund");
    expect(institution).toHaveAccessibleDescription("Institution");
    // fund, institution, then the name
    expect(fund.compareDocumentPosition(institution) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(institution.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // shown once: the part they came in is gone, the record's other parts stay
    expect(screen.getAllByRole("link", { name: "Parish office" })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Fund" })).toBeNull();
    screen.getByText("V/42");
    await expectNoA11yViolations(container);
  });

  it("puts the record's actions in its column's header row, or under its name without one", async () => {
    const { unmount } = renderRecord("plain");
    const heading = await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    const inRow = screen.getByRole("link", { name: "Find records related to Privilegia" });
    expect(inRow.closest("header")).toBeNull();
    expect(inRow.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    // the middle arrangement gives the description no column, so no row either
    setViewportWidth(1024);
    renderRecord("plain");
    const named = await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    const underName = screen.getByRole("link", { name: "Find records related to Privilegia" });
    expect(named.compareDocumentPosition(underName) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the header row's actions as icons while the description is narrow, named all along", async () => {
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
    // the width the description's rows switch at
    let descriptionWidth = 400;
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => descriptionWidth);
    try {
      renderRecord("plain");
      await screen.findByRole("heading", { level: 1, name: "Privilegia" });
      const related = () => screen.getByRole("link", { name: "Find records related to Privilegia" });
      await waitFor(() => expect(related()).not.toHaveTextContent("Find related"));

      descriptionWidth = 520;
      act(() => observers.forEach((notify) => notify([], {} as ResizeObserver)));
      expect(related()).toHaveTextContent("Find related");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows a structured value it cannot lay out as the raw text", async () => {
    renderRecord("unknown");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    expect(screen.queryByRole("table")).toBeNull();
    screen.getByText(UNKNOWN_JSON);
  });

  it("gives the description its own column once the viewport grows enough", async () => {
    setViewportWidth(1024);
    renderRecord("rec");
    await screen.findByRole("heading", { level: 1, name: "Privilegia" });
    expect(
      screen.queryByRole("separator", { name: "Width of the archival description column" }),
    ).toBeNull();
    act(() => setViewportWidth(1440));
    await screen.findByRole("separator", { name: "Width of the archival description column" });
  });
});

// two units of one archival description, for moving from one to the other
const FIRST_UNIT: ApuDetail = {
  ...DIGITIZED,
  uuid: "first",
  name: "Listina 1",
  apuType: ApuType.ArchDesc,
  digitalObjects: [],
  treePath: [
    { uuid: "root", name: "Fond", depth: 1, pos: 1, childCount: 2 },
    { uuid: "first", name: "Listina 1", depth: 2, pos: 1, childCount: 0 },
  ],
};
const SECOND_UNIT: ApuDetail = {
  ...FIRST_UNIT,
  uuid: "second",
  name: "Listina 2",
  treePath: [
    { uuid: "root", name: "Fond", depth: 1, pos: 1, childCount: 2 },
    { uuid: "second", name: "Listina 2", depth: 2, pos: 2, childCount: 0 },
  ],
};

// a unit with a scan, under a fund with one too
const ROOT_UNIT: ApuDetail = {
  ...FIRST_UNIT,
  uuid: "root",
  name: "Fond",
  digitalObjects: DIGITIZED.digitalObjects,
  treePath: [{ uuid: "root", name: "Fond", depth: 1, pos: 1, childCount: 1 }],
};
const PHONE_UNIT: ApuDetail = {
  ...FIRST_UNIT,
  uuid: "phone",
  name: "Listina 3",
  digitalObjects: DIGITIZED.digitalObjects,
  treePath: [
    { uuid: "root", name: "Fond", depth: 1, pos: 1, childCount: 1 },
    { uuid: "phone", name: "Listina 3", depth: 2, pos: 1, childCount: 0 },
  ],
};

describe("ApuPage on a phone", () => {
  beforeEach(() => setViewport(390, 800));
  // jsdom's own size again, for the suites after this one
  afterEach(() => setViewport(1024, 768));

  it("has the record's actions in a bar of their own, in the description when held sideways", async () => {
    detailByUuid.first = FIRST_UNIT;
    renderRecord("first");
    const heading = await screen.findByRole("heading", { level: 1, name: "Listina 1" });
    const related = () => screen.getByRole("link", { name: "Find records related to Listina 1" });
    // out of the description's flow: the lesser actions in a menu, under
    // their whole labels
    expect(screen.queryByRole("link", { name: /Find records related/ })).toBeNull();
    const more = screen.getByRole("button", { name: "More actions for Listina 1" });
    expect(heading.parentElement).not.toContainElement(more);
    fireEvent.click(more);
    expect(await screen.findByRole("menuitem", { name: "Find related" })).toHaveAttribute("href");
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    // held sideways two bars would take too much of the screen's height
    act(() => setViewport(800, 390));
    expect(related()).toHaveTextContent("Find related");
    expect(heading.parentElement).toContainElement(related());
    expect(screen.queryByRole("button", { name: /More actions/ })).toBeNull();
  });

  it("steps to the neighbouring records from the bar of actions", async () => {
    const sibling = (uuid: string, name: string, pos: number) => ({
      uuid,
      name,
      depth: 2,
      pos,
      childCount: 0,
    });
    const unit = (node: TreeNode): ApuDetail => ({
      ...PHONE_UNIT,
      uuid: node.uuid,
      name: node.name,
      treePath: [PHONE_UNIT.treePath[0], node],
    });
    const second = sibling("second", "Listina 2", 2);
    const third = sibling("third", "Listina 3", 3);
    detailByUuid.root = ROOT_UNIT;
    detailByUuid.second = unit(second);
    detailByUuid.third = unit(third);
    vi.mocked(apuApi.apuGetTreeNodes).mockClear();
    vi.mocked(apuApi.apuGetTreeNodes).mockImplementation(({ direction }) =>
      Promise.resolve(direction === "BEFORE" ? [sibling("first", "Listina 1", 1), second] : []),
    );
    try {
      renderRecord("third");
      await screen.findByRole("heading", { level: 1, name: "Listina 3" });
      // the nearest of those before it; the last of its series has none after
      const previous = await screen.findByRole("link", { name: "Previous record: Listina 2" });
      expect(previous).toHaveAttribute("href", "/apu/second");
      expect(screen.getByRole("button", { name: "No next record" })).toBeDisabled();
      const asked = vi.mocked(apuApi.apuGetTreeNodes).mock.calls.length;

      // the windows held more than the nearest sibling: the next record's
      // neighbours are among them, and the server is not asked again
      fireEvent.click(previous);
      await screen.findByRole("heading", { level: 1, name: "Listina 2" });
      expect(
        await screen.findByRole("link", { name: "Previous record: Listina 1" }),
      ).toHaveAttribute("href", "/apu/first");
      expect(screen.getByRole("link", { name: "Next record: Listina 3" })).toBeInTheDocument();
      expect(vi.mocked(apuApi.apuGetTreeNodes)).toHaveBeenCalledTimes(asked);
    } finally {
      vi.mocked(apuApi.apuGetTreeNodes).mockImplementation(() => Promise.resolve([]));
      // the siblings went into the trees' memory, which outlives the test
      forgetTrees();
    }
  });

  it("shows one view at a time, picked from a bar at the bottom", async () => {
    detailByUuid.root = ROOT_UNIT;
    detailByUuid.phone = PHONE_UNIT;
    const { container } = renderRecord("phone");
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });
    const views = screen.getByRole("tablist", { name: "Record views" });
    const [description, scan] = within(views).getAllByRole("tab");
    expect(description).toHaveAccessibleName("Description");
    expect(scan).toHaveAccessibleName("Preview");
    expect(description).toHaveAttribute("aria-selected", "true");
    // the description alone; the tree waits behind its button
    expect(screen.queryByRole("tree")).toBeNull();
    expect(screen.queryByRole("toolbar", { name: "Viewer controls" })).toBeNull();
    // the scan waits out of sight, laid out, so it opens without a jump (out
    // of sight, its controls have no accessible name to query by)
    expect(screen.getByRole("toolbar", { hidden: true })).toHaveAttribute(
      "aria-label",
      "Viewer controls",
    );
    await expectNoA11yViolations(container);

    // the scan, the record's name over it in place of the description's heading
    fireEvent.click(scan);
    screen.getByRole("toolbar", { name: "Viewer controls" });
    expect(screen.getAllByRole("heading", { level: 1 }).map((heading) => heading.textContent)).toEqual([
      "Listina 3",
    ]);
    await expectNoA11yViolations(container);
  });

  it("brings the reader back to where they were in the description after the scan", async () => {
    detailByUuid.phone = PHONE_UNIT;
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    renderRecord("phone");
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });
    vi.spyOn(window, "scrollY", "get").mockReturnValue(300);

    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
    fireEvent.click(screen.getByRole("tab", { name: "Description" }));
    await waitFor(() => expect(scrollTo).toHaveBeenLastCalledWith(0, 300));
  });

  it("shows the scan's first page in the description, with how many more there are, and opens the scan from it", async () => {
    const [dao] = DIGITIZED.digitalObjects;
    const morePages = [2, 3].map((position) => ({
      id: `t${position}`,
      fileType: FileType.Thumbnail,
      position,
      url: `/api/v1/daofile/t${position}`,
    }));
    detailByUuid.phone = {
      ...PHONE_UNIT,
      digitalObjects: [{ ...dao, files: [...dao.files, ...morePages] }],
    };
    renderRecord("phone");
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });

    const teaser = screen.getByRole("button", { name: "Show the preview +2 more" });
    expect(within(teaser).getByRole("img")).toHaveAttribute("src", "/api/v1/daofile/t1");
    fireEvent.click(teaser);
    expect(screen.getByRole("tab", { name: "Preview" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens the scan at the page a link names, and keeps the address at the page shown", async () => {
    const [dao] = DIGITIZED.digitalObjects;
    const morePages = [2, 3].map((position) => ({
      id: `t${position}`,
      fileType: FileType.Thumbnail,
      position,
      url: `/api/v1/daofile/t${position}`,
    }));
    detailByUuid.phone = {
      ...PHONE_UNIT,
      digitalObjects: [{ ...dao, files: [...dao.files, ...morePages] }],
    };
    renderWithProviders(
      <Routes>
        <Route
          path="apu/:uuid"
          element={
            <>
              <ApuPage />
              <AddressProbe />
            </>
          }
        />
      </Routes>,
      { initialEntries: ["/apu/phone?file=t3"] },
    );
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });
    // a link that names a page is a link to the scan
    expect(screen.getByRole("tab", { name: "Preview" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Page")).toHaveValue(3);

    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("?file=t2"));
  });

  it("names the scan's page in the address once the phone opens the scan", async () => {
    detailByUuid.phone = PHONE_UNIT;
    renderWithProviders(
      <Routes>
        <Route
          path="apu/:uuid"
          element={
            <>
              <ApuPage />
              <AddressProbe />
            </>
          }
        />
      </Routes>,
      { initialEntries: ["/apu/phone"] },
    );
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });
    expect(screen.getByTestId("address").textContent).toBe("");

    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
    await waitFor(() => expect(screen.getByTestId("address").textContent).toMatch(/^\?file=.+/));

    // back in the description the address names no page
    fireEvent.click(screen.getByRole("tab", { name: "Description" }));
    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe(""));

    // opening the scan is a step in the history: Back returns to the description
    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));
    await waitFor(() => expect(screen.getByTestId("address").textContent).toMatch(/^\?file=.+/));
    fireEvent.click(screen.getByRole("button", { name: "Browser back" }));
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Description" })).toHaveAttribute("aria-selected", "true"),
    );
    expect(screen.getByTestId("address").textContent).toBe("");
  });

  it("leaves the count out for a scan of one page, and the whole of it on a large screen", async () => {
    detailByUuid.phone = PHONE_UNIT;
    const { unmount } = renderRecord("phone");
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });
    screen.getByRole("button", { name: "Show the preview" });
    unmount();

    setViewport(1280, 900);
    renderRecord("phone");
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });
    expect(screen.queryByRole("button", { name: /Show the preview/ })).toBeNull();
  });

  it("opens the tree as a sidebar over the view, gone once a record is picked", async () => {
    detailByUuid.root = ROOT_UNIT;
    detailByUuid.phone = PHONE_UNIT;
    renderRecord("phone");
    await screen.findByRole("heading", { level: 1, name: "Listina 3" });
    fireEvent.click(screen.getByRole("tab", { name: "Preview" }));

    const treeButton = screen.getByRole("button", { name: "Tree" });
    expect(treeButton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(treeButton);
    const sidebar = await screen.findByRole("dialog", { name: "Archival description tree" });
    // found before axe runs: in jsdom the dialog's focus trap marks the
    // sidebar aria-hidden while axe walks it, which a browser does not
    const fund = within(sidebar).getByRole("button", { name: "Fond" });
    await expectNoA11yViolations(sidebar);

    // the record picked opens in the view the reader was in
    fireEvent.click(fund);
    await screen.findByRole("heading", { level: 1, name: "Fond" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("tab", { name: "Preview" })).toHaveAttribute("aria-selected", "true");
  });

  it("closes the tree's sidebar from the bar, where its button turns into Close, or with Esc", async () => {
    detailByUuid.first = FIRST_UNIT;
    renderRecord("first");
    await screen.findByRole("heading", { level: 1, name: "Listina 1" });
    // a record without a scan: the description its only view
    expect(screen.queryByRole("tab", { name: "Preview" })).toBeNull();
    const treeButton = screen.getByRole("button", { name: "Tree" });

    fireEvent.click(treeButton);
    await screen.findByRole("dialog", { name: "Archival description tree" });
    expect(treeButton).toHaveAccessibleName("Close the archival description tree");
    expect(treeButton).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(treeButton);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(treeButton).toHaveAccessibleName("Tree");

    fireEvent.click(treeButton);
    const reopened = await screen.findByRole("dialog", { name: "Archival description tree" });
    fireEvent.keyDown(reopened, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("puts the page beside the tree's sidebar out of reach, but not the bar", async () => {
    detailByUuid.first = FIRST_UNIT;
    renderRecord("first");
    const heading = await screen.findByRole("heading", { level: 1, name: "Listina 1" });
    const treeButton = screen.getByRole("button", { name: "Tree" });
    expect(heading.closest("[inert]")).toBeNull();

    fireEvent.click(treeButton);
    await screen.findByRole("dialog", { name: "Archival description tree" });
    expect(heading.closest("[inert]")).not.toBeNull();
    expect(treeButton.closest("[inert]")).toBeNull();

    fireEvent.click(treeButton);
    await waitFor(() => expect(heading.closest("[inert]")).toBeNull());
  });
});

function OpenSecondUnit() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate("/apu/second")}>
      Open the second unit
    </button>
  );
}

describe("ApuPage moving to another record", () => {
  it("keeps the page and its tree, marked busy, while the next record loads", async () => {
    detailByUuid.first = FIRST_UNIT;
    renderWithProviders(
      <>
        <OpenSecondUnit />
        <Routes>
          <Route path="apu/:uuid" element={<ApuPage />} />
        </Routes>
      </>,
      { initialEntries: ["/apu/first"] },
    );
    const firstHeading = await screen.findByRole("heading", { level: 1, name: "Listina 1" });
    let arrive: (detail: ApuDetail) => void = () => {};
    vi.mocked(apuApi.apuGetDetail).mockImplementationOnce(
      () => new Promise((resolve) => (arrive = resolve)),
    );

    fireEvent.click(screen.getByRole("button", { name: "Open the second unit" }));

    // no spinner in place of the page: the tree would go down with it
    expect(firstHeading).toBeInTheDocument();
    expect(screen.getByRole("tree")).toBeInTheDocument();
    expect(firstHeading.closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");

    await act(async () => arrive(SECOND_UNIT));
    const secondHeading = await screen.findByRole("heading", { level: 1, name: "Listina 2" });
    expect(secondHeading.closest("[aria-busy]")).toHaveAttribute("aria-busy", "false");
  });
});
