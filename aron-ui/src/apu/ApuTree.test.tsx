import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TreeDirection, type TreeNode } from "../api/generated";
import { expectNoA11yViolations } from "../test/a11y";
import ApuTree from "./ApuTree";
import { forgetTrees, rememberSiblings } from "./apuTreeMemory";

vi.mock("../api/client", () => ({
  apuApi: { apuGetTreeNodes: vi.fn() },
}));

const { apuApi } = await import("../api/client");

// a record in the middle of a large series: windows can be loaded on both sides
const FUND: TreeNode = { uuid: "fund", name: "Archive of the town", depth: 0, pos: 1, childCount: 10 };
const CURRENT: TreeNode = {
  uuid: "current",
  // long enough that the pane can only ever draw part of it; the reference
  // stays out of the tree while there is a name
  name: "Vaclav Kucera reports on the sale of the indebted Zvetcinov estate",
  description: "inv. no. 6",
  depth: 1,
  pos: 6,
  childCount: 0,
};
const EARLIER: TreeNode = { uuid: "earlier", name: "Earlier letter", depth: 1, pos: 5, childCount: 0 };
/** A record without a name, known in the tree by its description. */
const LATER: TreeNode = {
  uuid: "later",
  name: "",
  description: "Later letter",
  depth: 1,
  pos: 7,
  childCount: 0,
};
/** The window "Load previous" brings in above EARLIER. */
const PRECEDING: TreeNode[] = [2, 3, 4].map((pos) => ({
  uuid: `preceding-${pos}`,
  name: `Letter ${pos}`,
  depth: 1,
  pos,
  childCount: 0,
}));

/** The fan-out the seed path triggers: siblings on both sides of the record. */
function serveFanOut() {
  vi.mocked(apuApi.apuGetTreeNodes).mockImplementation(({ uuid, direction }) => {
    if (uuid === CURRENT.uuid && direction === TreeDirection.Before) {
      return Promise.resolve([EARLIER]);
    }
    if (uuid === CURRENT.uuid && direction === TreeDirection.After) {
      return Promise.resolve([LATER]);
    }
    if (uuid === EARLIER.uuid && direction === TreeDirection.Before) {
      return Promise.resolve(PRECEDING);
    }
    return Promise.resolve([]);
  });
}

function renderTree() {
  return render(
    <MemoryRouter>
      <ApuTree treePath={[FUND, CURRENT]} currentUuid={CURRENT.uuid} />
    </MemoryRouter>,
  );
}

describe("ApuTree", () => {
  beforeEach(async () => {
    // the trees are remembered outside the component, so past the test's end
    forgetTrees();
    serveFanOut();
  });

  // restoreMocks undoes the spies, but not properties defined on a prototype
  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
    Reflect.deleteProperty(HTMLElement.prototype, "scrollTop");
    Reflect.deleteProperty(HTMLElement.prototype, "scrollHeight");
  });

  it("shows the record with the siblings it sits between", async () => {
    renderTree();
    await waitFor(() => expect(screen.getAllByRole("treeitem")).toHaveLength(4));
    const rows = screen.getAllByRole("treeitem");
    // tree order: the fund, then the record between the siblings surrounding it
    [FUND.name, EARLIER.name, CURRENT.name, LATER.description].forEach((label, index) => {
      expect(within(rows[index]).getByRole("button", { name: label })).toBeInTheDocument();
    });
  });

  it("completes a tree the steps to the neighbours have begun", async () => {
    // the record's previous/next buttons asked for one side only
    rememberSiblings([FUND, CURRENT], TreeDirection.Before, [EARLIER]);
    renderTree();
    // what they brought is there at once, the rest after the tree's own fan-out
    expect(screen.getByRole("button", { name: EARLIER.name })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole("treeitem")).toHaveLength(4));
    const rows = screen.getAllByRole("treeitem");
    [FUND.name, EARLIER.name, CURRENT.name, LATER.description].forEach((label, index) => {
      expect(within(rows[index]).getByRole("button", { name: label })).toBeInTheDocument();
    });
  });

  // a node is drawn on one line, so the whole name has to stay reachable
  it("carries the full name as the node's tooltip", async () => {
    renderTree();
    const label = await screen.findByRole("button", { name: CURRENT.name });
    expect(label).toHaveAttribute("title", CURRENT.name);
  });

  it("marks the open record as the current one", async () => {
    renderTree();
    const label = await screen.findByRole("button", { name: CURRENT.name });
    expect(label).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("treeitem")[2]).toHaveAttribute("aria-selected", "true");
  });

  /**
   * jsdom has no layout engine, so the pane and the row are given their
   * geometry by hand; what this pins is the arithmetic and the target - the
   * pane's own scroll position, never the document's, which would drag the
   * header out of view.
   */
  it("brings the open record into the middle of the pane", async () => {
    const PANE_HEIGHT = 240;
    const ROW_TOP = 400;
    const ROW_HEIGHT = 24;
    const scrolled: number[] = [];
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      const isPane = this.querySelector('[role="tree"]') !== null;
      const top = isPane ? 0 : ROW_TOP;
      const height = isPane ? PANE_HEIGHT : ROW_HEIGHT;
      return { top, height, bottom: top + height } as DOMRect;
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      value: PANE_HEIGHT,
    });
    Object.defineProperty(HTMLElement.prototype, "scrollTop", {
      configurable: true,
      get: () => 0,
      set: (value: number) => scrolled.push(value),
    });
    const scrollPage = vi.spyOn(window, "scrollTo");

    renderTree();
    await screen.findByRole("button", { name: CURRENT.name });

    await waitFor(() => expect(scrolled).toEqual([ROW_TOP - (PANE_HEIGHT - ROW_HEIGHT) / 2]));
    expect(scrollPage).not.toHaveBeenCalled();
  });

  /**
   * The pane's height is faked from the number of rows, so inserting above the
   * reader really does grow the content: what this pins is that the reader keeps
   * their place instead of being pushed down by the new rows.
   */
  it("keeps the reader's place when earlier siblings arrive", async () => {
    const ROW = 24;
    let scrollTop = 0;
    // how many rows the tree held each time it positioned the pane itself
    const rowsWhenPlaced: number[] = [];
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return ROW * this.querySelectorAll('[role="treeitem"]').length;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "scrollTop", {
      configurable: true,
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = value;
        rowsWhenPlaced.push(document.querySelectorAll('[role="treeitem"]').length);
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <ApuTree treePath={[FUND, CURRENT]} currentUuid={CURRENT.uuid} />
      </MemoryRouter>,
    );
    await screen.findByRole("button", { name: "Load previous" });
    // The tree centres the open record once its four rows are in, in an effect
    // that may run after the button is shown; a reader scrolls only after that.
    await waitFor(() => expect(rowsWhenPlaced).toContain(4));

    // the reader has scrolled down before asking for the earlier window
    scrollTop = 4 * ROW;
    await user.click(screen.getByRole("button", { name: "Load previous" }));

    await waitFor(() => expect(screen.getAllByRole("treeitem")).toHaveLength(7));
    expect(scrollTop).toBe(4 * ROW + PRECEDING.length * ROW);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderTree();
    await screen.findByRole("button", { name: CURRENT.name });
    await expectNoA11yViolations(container);
  });

  describe("in a fund with a series", () => {
    // three levels, so the open record has an ancestor that is not the root
    const ARCHIVE: TreeNode = { uuid: "archive", name: "Estate archive", depth: 0, pos: 1, childCount: 1 };
    const SERIES: TreeNode = { uuid: "series", name: "Correspondence", depth: 1, pos: 1, childCount: 3 };
    const FIRST: TreeNode = { uuid: "first", name: "First letter", depth: 2, pos: 1, childCount: 0 };
    const SECOND: TreeNode = { uuid: "second", name: "Second letter", depth: 2, pos: 2, childCount: 0 };
    const THIRD: TreeNode = { uuid: "third", name: "Third file", depth: 2, pos: 3, childCount: 1 };
    const ENCLOSURE: TreeNode = { uuid: "enclosure", name: "Enclosure", depth: 3, pos: 1, childCount: 0 };

    const rowOf = (node: TreeNode) => screen.getByRole("button", { name: node.name }).parentElement!;
    const itemOf = (node: TreeNode) => rowOf(node).closest('[role="treeitem"]')!;

    function renderSeries(current: TreeNode) {
      return render(
        <MemoryRouter>
          <ApuTree treePath={[ARCHIVE, SERIES, current]} currentUuid={current.uuid} />
        </MemoryRouter>,
      );
    }

    beforeEach(() => {
      vi.mocked(apuApi.apuGetTreeNodes).mockImplementation(({ uuid, direction }) => {
        if (uuid === SECOND.uuid && direction === TreeDirection.Before) {
          return Promise.resolve([FIRST]);
        }
        if (uuid === SECOND.uuid && direction === TreeDirection.After) {
          return Promise.resolve([THIRD]);
        }
        if (uuid === THIRD.uuid && direction === TreeDirection.Under) {
          return Promise.resolve([ENCLOSURE]);
        }
        return Promise.resolve([]);
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, "scrollTo");
    });

    // a pinned row is released at the end of its own item, so children have to
    // be inside the item of their parent
    it("nests the children of a node in a group inside its item", async () => {
      const { container } = renderSeries(SECOND);
      await screen.findByRole("button", { name: THIRD.name });

      const seriesGroup = within(itemOf(SERIES) as HTMLElement).getByRole("group");
      expect(seriesGroup.parentElement?.parentElement).toBe(itemOf(SERIES));
      [FIRST, SECOND, THIRD].forEach((node) => {
        expect(itemOf(node).parentElement).toBe(seriesGroup);
        expect(itemOf(node)).toHaveAttribute("aria-level", "3");
      });
      expect(itemOf(SERIES).parentElement).toHaveAttribute("role", "group");
      expect(itemOf(SERIES).parentElement?.closest('[role="treeitem"]')).toBe(itemOf(ARCHIVE));
      await expectNoA11yViolations(container);
    });

    it("pins the rows that have children shown, each below the levels above it", async () => {
      renderSeries(SECOND);
      await screen.findByRole("button", { name: THIRD.name });

      expect(rowOf(ARCHIVE)).toHaveAttribute("data-pinned");
      expect(rowOf(ARCHIVE)).toHaveStyle({ top: "0px" });
      expect(rowOf(SERIES)).toHaveAttribute("data-pinned");
      expect(rowOf(SERIES)).toHaveStyle({ top: "24px" });
      // shallower rows cover deeper ones
      expect(Number(rowOf(ARCHIVE).style.zIndex)).toBeGreaterThan(Number(rowOf(SERIES).style.zIndex));
      // a leaf and a node whose children are not shown scroll with the rest
      expect(rowOf(SECOND)).not.toHaveAttribute("data-pinned");
      expect(rowOf(THIRD)).not.toHaveAttribute("data-pinned");
    });

    it("marks the way down to the open record, but not the root", async () => {
      renderSeries(SECOND);
      await screen.findByRole("button", { name: THIRD.name });

      expect(rowOf(SERIES)).toHaveAttribute("data-selected-ancestor");
      expect(rowOf(ARCHIVE)).not.toHaveAttribute("data-selected-ancestor");
      expect(rowOf(SECOND)).not.toHaveAttribute("data-selected-ancestor");
      expect(rowOf(FIRST)).not.toHaveAttribute("data-selected-ancestor");
    });

    it("unfolds the way to the open record when asked to show it", async () => {
      // jsdom does not scroll, so the pane's scrollTo is missing altogether
      const scrollTo = vi.fn();
      Object.defineProperty(Element.prototype, "scrollTo", { configurable: true, value: scrollTo });
      const scrollPage = vi.spyOn(window, "scrollTo");
      const user = userEvent.setup();
      renderSeries(SECOND);
      await screen.findByRole("button", { name: THIRD.name });

      await user.click(screen.getByRole("button", { name: `Collapse ${SERIES.name}` }));
      expect(screen.queryByRole("button", { name: SECOND.name })).not.toBeInTheDocument();
      expect(scrollTo).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Show the open record" }));

      expect(await screen.findByRole("button", { name: SECOND.name })).toBeInTheDocument();
      await waitFor(() =>
        expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: "smooth" })),
      );
      // the pane itself was scrolled
      expect(scrollTo.mock.contexts[0]).toBe(screen.getByRole("tree").parentElement);
      expect(scrollPage).not.toHaveBeenCalled();
    });

    /**
     * Opening a node goes through the page's loading state, which unmounts the
     * tree: what was loaded and unfolded has to be there when it comes back.
     */
    it("keeps the loaded tree when another of its nodes is opened", async () => {
      const user = userEvent.setup();
      const first = renderSeries(SECOND);
      await user.click(await screen.findByRole("button", { name: `Expand ${THIRD.name}` }));
      await screen.findByRole("button", { name: ENCLOSURE.name });
      first.unmount();
      vi.mocked(apuApi.apuGetTreeNodes).mockClear();

      renderSeries(FIRST);

      // drawn at once, not after a new fan-out
      expect(screen.getByRole("button", { name: ENCLOSURE.name })).toBeInTheDocument();
      expect(itemOf(THIRD)).toHaveAttribute("aria-expanded", "true");
      expect(itemOf(FIRST)).toHaveAttribute("aria-selected", "true");
      expect(itemOf(SECOND)).toHaveAttribute("aria-selected", "false");
      expect(screen.getByRole("button", { name: FIRST.name })).toHaveAttribute("aria-current", "page");
      await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
      expect(apuApi.apuGetTreeNodes).not.toHaveBeenCalled();
    });

    it("keeps what the reader folded when another node is opened", async () => {
      const user = userEvent.setup();
      const first = renderSeries(SECOND);
      await user.click(await screen.findByRole("button", { name: `Expand ${THIRD.name}` }));
      await user.click(await screen.findByRole("button", { name: `Collapse ${THIRD.name}` }));
      vi.mocked(apuApi.apuGetTreeNodes).mockClear();

      // the page had the record cached, so the tree was not even unmounted
      first.rerender(
        <MemoryRouter>
          <ApuTree treePath={[ARCHIVE, SERIES, FIRST]} currentUuid={FIRST.uuid} />
        </MemoryRouter>,
      );

      expect(itemOf(FIRST)).toHaveAttribute("aria-selected", "true");
      expect(itemOf(THIRD)).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("button", { name: ENCLOSURE.name })).not.toBeInTheDocument();
      expect(apuApi.apuGetTreeNodes).not.toHaveBeenCalled();
    });

    it("seeds the tree again for a record that is not in the loaded one", async () => {
      const first = renderSeries(SECOND);
      await screen.findByRole("button", { name: THIRD.name });
      first.unmount();
      vi.mocked(apuApi.apuGetTreeNodes).mockClear();

      renderSeries(ENCLOSURE);

      await screen.findByRole("button", { name: ENCLOSURE.name });
      expect(apuApi.apuGetTreeNodes).toHaveBeenCalled();
    });
  });
});
