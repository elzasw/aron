import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ApuSearchRequest,
  type ApuSearchResponse,
  ApuType,
  type FacetDef,
  type DatingFacetResult,
  type EnumFacetResult,
  FacetDisplay,
  FacetResultKind,
  FacetType,
  FilterKind,
  QueryMode,
  type RefFacetResult,
  SortMode,
  TotalRelation,
} from "../api/generated";
import { expectNoA11yViolations } from "../test/a11y";
import { renderWithProviders } from "../test/render";
import { setViewport } from "../test/viewport";
import SearchView from "./SearchView";
import { DATE_FACET, RELATED_FACET, TYPE_FACET } from "./filters";

/** What the server answers for a general search: the built-in facets, no section ones. */
const BUILT_IN_FACETS = [
  { code: TYPE_FACET, type: FacetType.Enum, label: "Record type", display: FacetDisplay.Always },
  { code: DATE_FACET, type: FacetType.Unitdate, label: "Dating", display: FacetDisplay.Always },
  { code: RELATED_FACET, type: FacetType.Ref, label: "Related to", display: FacetDisplay.Always },
];

const RESPONSE: ApuSearchResponse = {
  total: 4,
  totalRelation: TotalRelation.Eq,
  queryMode: QueryMode.Strict,
  sort: SortMode.DateAsc,
  items: [
    {
      uuid: "u-1",
      name: "Pardubice",
      description: "okresní město",
      apuType: ApuType.Entity,
      containsDigitalObjects: false,
    },
  ],
  // the contract types `facets` as the base FacetResult, so each subtype says
  // which one it is - the same discrimination the UI does when reading them
  facets: [
    {
      kind: FacetResultKind.Enum,
      code: TYPE_FACET,
      buckets: [
        { value: "ARCH_DESC", count: 3 },
        { value: "FUND", count: 1 },
      ],
    } as EnumFacetResult,
    {
      kind: FacetResultKind.Dating,
      code: DATE_FACET,
      bounds: { minYear: 1800, maxYear: 1910 },
      undatedCount: 2,
    } as DatingFacetResult,
    { kind: FacetResultKind.Ref, code: RELATED_FACET, buckets: [] } as RefFacetResult,
  ],
  typeCounts: [
    { apuType: ApuType.ArchDesc, count: 3 },
    { apuType: ApuType.Fund, count: 1 },
  ],
};

let facets: FacetDef[] = BUILT_IN_FACETS;
let response: ApuSearchResponse = RESPONSE;

// typed parameters, so an assertion on what the UI asked for is checked at build
// time rather than only when it runs
type FacetsCall = { apuType?: ApuType; lang?: string };
type SearchCall = { apuSearchRequest: ApuSearchRequest };

const searchGetFacets = vi.fn((_call: FacetsCall) => Promise.resolve(facets));
// as the server does, an answer to a hits-only request leaves the facets out
const searchSearch = vi.fn((call: SearchCall) =>
  Promise.resolve(
    call.apuSearchRequest.facets === false
      ? { ...response, facets: undefined, typeCounts: undefined }
      : response,
  ),
);

vi.mock("../api/client", () => ({
  searchApi: {
    searchGetFacets: (call: FacetsCall) => searchGetFacets(call),
    searchSearch: (call: SearchCall) => searchSearch(call),
  },
  apuApi: { apuGetDetail: vi.fn(() => Promise.resolve({ name: "Německo" })) },
}));

/** The general search - no apuType, which is the whole difference from a section. */
function renderGeneralSearch(url = "/apu") {
  return renderWithProviders(<SearchView titleKey="nav.search" />, { initialEntries: [url] });
}

/** The pager stands above and below the results; each is a landmark of its own name. */
const pagerAbove = () => screen.getByRole("navigation", { name: "Result pagination" });
const pagerBelow = () =>
  screen.getByRole("navigation", { name: "Result pagination, below the results" });

describe("SearchView, general search", () => {
  beforeEach(async () => {
    facets = BUILT_IN_FACETS;
    response = RESPONSE;
  });

  it("asks for facets without a section and offers the built-in ones", async () => {
    renderGeneralSearch();

    // no apuType goes out: that is what makes the server answer with the
    // built-in facets rather than a section's configured ones
    await waitFor(() =>
      expect(searchGetFacets).toHaveBeenCalledWith(
        expect.objectContaining({ apuType: undefined }),
      ),
    );
    for (const label of ["Record type", "Dating", "Related to"]) {
      expect(await screen.findByRole("heading", { level: 2, name: label })).toBeInTheDocument();
    }
  });

  it("keeps the type-count chips beside the type facet - they lead elsewhere", async () => {
    renderGeneralSearch();

    // the facet narrows in place; a chip leads into the section, which brings
    // that section's own facets, so both belong here
    expect(await screen.findByRole("checkbox", { name: /Archival records/ })).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Archival records (3)" }),
    ).toHaveAttribute("href", "/arch-desc");
  });

  it("shows a relation constraint once, in the facet rather than twice", async () => {
    const filters = JSON.stringify([
      { kind: FilterKind.Related, facet: RELATED_FACET, apus: ["u-9"] },
    ]);
    renderGeneralSearch(`/apu?f=${encodeURIComponent(filters)}`);

    // the chips exist for searches with no relation facet to show the constraint;
    // where the facet is offered, one is enough - and both carry the same
    // heading, so a duplicate would be invisible to the reader but not to a
    // screen reader working through the sidebar
    expect(await screen.findAllByRole("heading", { level: 2, name: "Related to" })).toHaveLength(1);
    expect(
      await screen.findAllByRole("button", { name: /Remove the relation filter/ }),
    ).toHaveLength(1);
  });

  it("narrows by record type without leaving the general search", async () => {
    renderGeneralSearch();
    const fonds = await screen.findByRole("checkbox", { name: /Archival fonds/ });

    await userEvent.click(fonds);

    // the filter lands in the URL, so the constraint is shareable and undoable
    await waitFor(() =>
      expect(searchSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({
            apuType: undefined,
            filters: [{ kind: FilterKind.Values, facet: TYPE_FACET, values: ["FUND"] }],
          }),
        }),
      ),
    );
  });

  it("sums up the applied filters above the results, each removable by itself", async () => {
    const filters = JSON.stringify([
      { kind: FilterKind.Values, facet: TYPE_FACET, values: ["FUND"] },
      // within the dating the answer reports: the facet narrows a range that is not
      { kind: FilterKind.Range, facet: DATE_FACET, from: "1820", to: "1850" },
    ]);
    renderGeneralSearch(`/apu?f=${encodeURIComponent(filters)}`);

    const applied = await screen.findByRole("list", { name: "Applied filters" });
    // a value under the label its facet shows it by, not its code
    await waitFor(() =>
      expect(within(applied).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
        "Record type: Archival fonds",
        "Dating: 1820–1850",
      ]),
    );

    await userEvent.click(
      within(applied).getByRole("button", { name: "Remove the filter Record type: Archival fonds" }),
    );

    await waitFor(() =>
      expect(searchSearch).toHaveBeenLastCalledWith(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({
            filters: [{ kind: FilterKind.Range, facet: DATE_FACET, from: "1820", to: "1850" }],
          }),
        }),
      ),
    );
    expect(within(applied).getAllByRole("listitem")).toHaveLength(1);
  });

  it("turns a page with the hits alone and keeps the facets it has", async () => {
    response = { ...RESPONSE, total: 25 };
    renderGeneralSearch();
    // nothing was in hand, so the first answer had to bring the facets
    await waitFor(() =>
      expect(searchSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({ from: 0, facets: true }),
        }),
      ),
    );
    await screen.findByRole("checkbox", { name: /Archival records/ });

    await userEvent.click(within(pagerAbove()).getByRole("button", { name: "Next page" }));

    // the facets describe the whole result, which a page turn leaves as it is:
    // every aggregation behind them is spared
    await waitFor(() =>
      expect(searchSearch.mock.calls.at(-1)?.[0]).toEqual(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({ from: 10, facets: false }),
        }),
      ),
    );
    // and the answer without them leaves the sidebar and the chips as they were
    expect(screen.getByRole("checkbox", { name: /Archival records/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Archival records (3)" })).toBeInTheDocument();
  });

  it("repeats the pager below the results, without the sort", async () => {
    renderGeneralSearch();
    await screen.findByRole("heading", { level: 2, name: "Search results" });

    expect(pagerAbove()).toBeInTheDocument();
    expect(within(pagerBelow()).getByRole("button", { name: "Next page" })).toBeInTheDocument();
    expect(within(pagerBelow()).getByRole("combobox", { name: "Per page:" })).toBeInTheDocument();
    // the sort reorders the whole list, so it is offered at its head only
    expect(screen.getAllByRole("combobox", { name: "Sort by:" })).toHaveLength(1);
    expect(within(pagerAbove()).getByRole("combobox", { name: "Sort by:" })).toBeInTheDocument();
  });

  it("shows the order the server chose, and offers best match only with a query", async () => {
    // no sort in the URL: the request leaves the choice to the server, whose
    // answer says which order the results are in
    const browsing = renderGeneralSearch();
    const browsingSort = await screen.findByRole("combobox", { name: "Sort by:" });
    expect(searchSearch).toHaveBeenLastCalledWith({
      apuSearchRequest: expect.objectContaining({ sort: undefined }),
    });
    expect(browsingSort).toHaveValue(SortMode.DateAsc);
    // nothing is ranked without a query
    expect(within(browsingSort).queryByRole("option", { name: "Best match" })).not.toBeInTheDocument();
    browsing.unmount();

    response = { ...RESPONSE, sort: SortMode.Relevance };
    renderGeneralSearch("/apu?q=Pardubice");
    const querySort = await screen.findByRole("combobox", { name: "Sort by:" });
    await waitFor(() => expect(querySort).toHaveValue(SortMode.Relevance));
    expect(within(querySort).getByRole("option", { name: "Best match" })).toBeInTheDocument();
  });

  it("asks for the order the reader picks", async () => {
    renderGeneralSearch();
    const sort = await screen.findByRole("combobox", { name: "Sort by:" });

    await userEvent.selectOptions(sort, "Name A–Z");

    await waitFor(() =>
      expect(searchSearch).toHaveBeenLastCalledWith({
        apuSearchRequest: expect.objectContaining({ sort: SortMode.Name }),
      }),
    );
    expect(sort).toHaveValue(SortMode.Name);
  });

  it("goes back to the automatic order when the reader picks best match", async () => {
    response = { ...RESPONSE, sort: SortMode.Relevance };
    renderGeneralSearch("/apu?q=Pardubice");
    const sort = await screen.findByRole("combobox", { name: "Sort by:" });
    await userEvent.selectOptions(sort, "Name A–Z");
    await waitFor(() =>
      expect(searchSearch).toHaveBeenLastCalledWith({
        apuSearchRequest: expect.objectContaining({ sort: SortMode.Name }),
      }),
    );

    await userEvent.selectOptions(sort, "Best match");

    // pinned, it would outlast the query and label the name order "best match"
    await waitFor(() =>
      expect(searchSearch).toHaveBeenLastCalledWith({
        apuSearchRequest: expect.objectContaining({ sort: undefined }),
      }),
    );
  });

  it("leaves the order to the server when the URL names none it knows", async () => {
    renderGeneralSearch("/apu?sort=AUTO");
    const sort = await screen.findByRole("combobox", { name: "Sort by:" });

    expect(searchSearch).toHaveBeenLastCalledWith({
      apuSearchRequest: expect.objectContaining({ sort: undefined }),
    });
    await waitFor(() => expect(sort).toHaveValue(SortMode.DateAsc));
  });

  it("offers no pager below a search that found nothing", async () => {
    response = { ...RESPONSE, total: 0, items: [] };
    renderGeneralSearch();
    await screen.findByText("No records match the given criteria.");

    expect(pagerAbove()).toBeInTheDocument();
    expect(
      screen.queryByRole("navigation", { name: "Result pagination, below the results" }),
    ).not.toBeInTheDocument();
  });

  it("returns to the head of the results after a page turn below them", async () => {
    // jsdom lays nothing out and has no scrollIntoView at all
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    try {
      response = { ...RESPONSE, total: 25 };
      renderGeneralSearch();
      await screen.findByRole("heading", { level: 2, name: "Search results" });

      await userEvent.click(within(pagerBelow()).getByRole("button", { name: "Next page" }));

      await waitFor(() =>
        expect(searchSearch.mock.calls.at(-1)?.[0]).toEqual(
          expect.objectContaining({ apuSearchRequest: expect.objectContaining({ from: 10 }) }),
        ),
      );
      // the reader stood at the end of a list that is replaced: the view goes
      // to its head and the focus with it, or the next Tab would pull the view
      // back down to the pressed button
      const title = screen.getByRole("heading", { level: 1 });
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(title);
      expect(title).toHaveFocus();
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });

  it("asks for the facets again once the search itself changes", async () => {
    response = { ...RESPONSE, total: 25 };
    // a shared link into a later page: no facets in hand, so they come along
    renderGeneralSearch("/apu?p=2");
    await waitFor(() =>
      expect(searchSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({ from: 10, facets: true }),
        }),
      ),
    );

    await userEvent.click(await screen.findByRole("checkbox", { name: /Archival fonds/ }));

    // a narrowed search is another matching set, with facets of its own
    await waitFor(() =>
      expect(searchSearch.mock.calls.at(-1)?.[0]).toEqual(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({
            from: 0,
            filters: [{ kind: FilterKind.Values, facet: TYPE_FACET, values: ["FUND"] }],
            facets: true,
          }),
        }),
      ),
    );
  });

  it("clears every filter at once and returns to the first page", async () => {
    const filters = [
      { kind: FilterKind.Values, facet: TYPE_FACET, values: ["FUND"] },
      { kind: FilterKind.Range, facet: DATE_FACET, from: "1850", to: "1900" },
    ];
    const { container } = renderGeneralSearch(
      `/apu?q=praha&p=2&f=${encodeURIComponent(JSON.stringify(filters))}`,
    );
    await waitFor(() =>
      expect(searchSearch).toHaveBeenCalledWith(
        expect.objectContaining({ apuSearchRequest: expect.objectContaining({ from: 10 }) }),
      ),
    );
    await expectNoA11yViolations(container);

    await userEvent.click(await screen.findByRole("button", { name: "Clear filters" }));

    // the query is not a filter: it keeps its own box, and stays
    await waitFor(() =>
      expect(searchSearch.mock.calls.at(-1)?.[0]).toEqual(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({ query: "praha", filters: [], from: 0 }),
        }),
      ),
    );
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("offers nothing to clear while no filter is active", async () => {
    renderGeneralSearch();
    await screen.findByRole("heading", { level: 2, name: "Dating" });

    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("offers only records a relation can point at, and says which is which", async () => {
    renderGeneralSearch();
    const picker = await screen.findByRole("textbox", { name: "Related to – find a record" });

    await userEvent.type(picker, "par");

    // one apuType per request would not do: a relation points at an access
    // point, an archive, a fond or an aid, and never at an archival record - so
    // the scope travels as a filter on the built-in type facet
    await waitFor(() =>
      expect(searchSearch).toHaveBeenCalledWith(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({
            query: "par",
            filters: [
              {
                kind: FilterKind.Values,
                facet: TYPE_FACET,
                values: ["ENTITY", "INSTITUTION", "FUND", "FINDING_AID"],
              },
            ],
          }),
        }),
      ),
    );

    // two access points of one name are common, so the offer carries what tells
    // them apart
    const offered = await screen.findByRole("button", { name: /Pardubice/ });
    expect(offered).toHaveTextContent("okresní město");
  });

  it("empties the box once a condition is added, so the next one can be typed", async () => {
    renderGeneralSearch();
    const picker = await screen.findByRole("textbox", { name: "Related to – find a record" });
    await userEvent.type(picker, "par");

    await userEvent.click(await screen.findByRole("button", { name: /Pardubice/ }));

    expect(picker).toHaveValue("");
    await waitFor(() =>
      expect(searchSearch.mock.calls.at(-1)?.[0]).toEqual(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({
            filters: [expect.objectContaining({ kind: FilterKind.Related, apus: ["u-1"] })],
          }),
        }),
      ),
    );
  });

  it("reports an empty result only once the query could be one", async () => {
    response = { ...RESPONSE, items: [] };
    renderGeneralSearch();
    const picker = await screen.findByRole("textbox", { name: "Related to – find a record" });

    // three characters is long enough for the server to match part of a word, so
    // an empty answer is a real one
    await userEvent.type(picker, "čes");
    expect(await screen.findByText("No matching records")).toBeInTheDocument();

    // back below that, the same emptiness says only that a word is unfinished -
    // the search still runs, because a short name matches itself exactly
    await userEvent.type(picker, "{backspace}{backspace}");
    await waitFor(() =>
      expect(screen.queryByText("No matching records")).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(searchSearch).toHaveBeenCalledWith(
        expect.objectContaining({ apuSearchRequest: expect.objectContaining({ query: "č" }) }),
      ),
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = renderGeneralSearch();
    await screen.findByRole("heading", { level: 2, name: "Dating" });

    await expectNoA11yViolations(container);
  });

  it("nests its headings, so the outline can be walked", async () => {
    // the page title, then the results as a section of it, then one heading per
    // record. Without the middle one the outline jumped from h1 to h3, which is
    // what a screen-reader user navigates by
    renderGeneralSearch();
    await screen.findByRole("heading", { level: 2, name: "Search results" });

    const levels = screen
      .getAllByRole("heading")
      .map((heading) => Number(heading.tagName.substring(1)));
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i], `heading ${i} after level ${levels[i - 1]}`).toBeLessThanOrEqual(
        levels[i - 1] + 1,
      );
    }
  });
});

/**
 * A section search whose deployment configures a dependent facet: RECORD~TYPE is
 * offered only once UNIT~TYPE has "matrika" selected. That is what the compound
 * when-condition of searchConfig.yaml means, and the old portal evaluates it in
 * its sidebar for the same reason this does - whether it holds depends on the
 * filters, which only the client holds.
 */
describe("SearchView on a phone", () => {
  beforeEach(() => {
    facets = BUILT_IN_FACETS;
    response = RESPONSE;
    setViewport(390, 800);
  });

  afterEach(() => setViewport(1024, 768));

  it("has the filters in a sidebar opened from the bar, the search box left with the results", async () => {
    const user = userEvent.setup();
    renderGeneralSearch();

    const open = await screen.findByRole("button", { name: "Filters" });
    expect(open).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("textbox", { name: "Search" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Record type" })).not.toBeInTheDocument();

    await user.click(open);

    const sidebar = await screen.findByRole("dialog", { name: "Filters" });
    expect(
      await within(sidebar).findByRole("heading", { level: 2, name: "Record type" }),
    ).toBeInTheDocument();
    // the bar's button closes what it opened
    expect(screen.getByRole("button", { name: "Close the filters" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    await user.click(within(sidebar).getByRole("button", { name: /^Show \d+ results?$/ }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Filters" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("button", { name: "Filters" })).toHaveFocus();
  });
});

describe("SearchView on a phone, the results' bar", () => {
  beforeEach(() => {
    facets = BUILT_IN_FACETS;
    response = RESPONSE;
    setViewport(390, 800);
  });

  afterEach(() => setViewport(1024, 768));

  it("stands for both pagers, the order and the page size behind its settings", async () => {
    const user = userEvent.setup();
    renderGeneralSearch();

    const bar = await screen.findByRole("navigation", { name: "Result pagination" });
    const pageSelect = within(bar).getByRole("combobox", { name: "Page" });
    expect(pageSelect).toHaveValue("1");
    // the list is plain numbers, the current page's too; the number of pages
    // stands in the closed select alone
    const pageOptions = within(pageSelect).getAllByRole("option");
    expect(pageOptions[0].textContent).toBe("1");
    expect(within(bar).getByText(`1 / ${pageOptions.length}`)).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(
      screen.queryByRole("navigation", { name: "Result pagination, below the results" }),
    ).not.toBeInTheDocument();
    // neither select is on the page itself
    expect(screen.queryByRole("combobox", { name: "Sort by:" })).not.toBeInTheDocument();

    await user.click(within(bar).getByRole("button", { name: "Order and page size" }));
    // jsdom lays nothing out, so Fluent's focus trap never takes the popover
    // for the active one and leaves it aria-hidden - in a browser it is not
    const inSettings = { hidden: true };
    await user.selectOptions(
      await screen.findByRole("combobox", { name: "Per page:", ...inSettings }),
      "20",
    );
    await waitFor(() =>
      expect(searchSearch).toHaveBeenLastCalledWith(
        expect.objectContaining({ apuSearchRequest: expect.objectContaining({ size: 20 }) }),
      ),
    );

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort by:", ...inSettings }),
      "DATE_ASC",
    );
    await waitFor(() =>
      expect(searchSearch).toHaveBeenLastCalledWith(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({ sort: SortMode.DateAsc, size: 20 }),
        }),
      ),
    );
  });
});

describe("SearchView, a facet that waits for another", () => {
  const PARENT = "UNIT~TYPE";
  const DEPENDENT = "RECORD~TYPE";

  const SECTION_FACETS: FacetDef[] = [
    { code: PARENT, type: FacetType.Enum, label: "Kind of material", display: FacetDisplay.Always },
    {
      code: DEPENDENT,
      type: FacetType.Enum,
      label: "Kind of record",
      display: FacetDisplay.Always,
      offeredWhen: [{ facet: PARENT, value: "matrika" }],
    },
  ];

  const SECTION_RESPONSE: ApuSearchResponse = {
    ...RESPONSE,
    facets: [
      {
        kind: FacetResultKind.Enum,
        code: PARENT,
        buckets: [{ value: "matrika", count: 9 }],
      } as EnumFacetResult,
      {
        kind: FacetResultKind.Enum,
        code: DEPENDENT,
        buckets: [{ value: "birth", count: 2 }],
      } as EnumFacetResult,
    ],
    typeCounts: [],
  };

  function renderSection(url: string) {
    return renderWithProviders(<SearchView apuType={ApuType.ArchDesc} titleKey="nav.search" />, {
      initialEntries: [url],
    });
  }

  const f = (filters: unknown[]) => `/arch-desc?f=${encodeURIComponent(JSON.stringify(filters))}`;

  beforeEach(async () => {
    facets = SECTION_FACETS;
    response = SECTION_RESPONSE;
  });

  it("is not offered until the selection it waits for is made", async () => {
    renderSection("/arch-desc");

    expect(await screen.findByRole("heading", { level: 2, name: "Kind of material" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Kind of record" })).not.toBeInTheDocument();
  });

  it("appears once that value is among the selected ones", async () => {
    renderSection(f([{ kind: FilterKind.Values, facet: PARENT, values: ["kroniky", "matrika"] }]));

    // the reader may be looking at several kinds at once, so any match counts
    expect(await screen.findByRole("heading", { level: 2, name: "Kind of record" })).toBeInTheDocument();
  });

  it("drops its constraint when that selection is gone", async () => {
    // a shared link whose parent selection is absent: the constraint has nothing
    // left to stand on, so it goes rather than narrowing the result invisibly
    renderSection(f([{ kind: FilterKind.Values, facet: DEPENDENT, values: ["birth"] }]));

    await waitFor(() =>
      expect(searchSearch.mock.calls.at(-1)?.[0]).toEqual(
        expect.objectContaining({
          apuSearchRequest: expect.objectContaining({ filters: [] }),
        }),
      ),
    );
    expect(screen.queryByRole("heading", { name: "Kind of record" })).not.toBeInTheDocument();
  });

  it("keeps a constraint whose condition still holds", async () => {
    renderSection(
      f([
        { kind: FilterKind.Values, facet: PARENT, values: ["matrika"] },
        { kind: FilterKind.Values, facet: DEPENDENT, values: ["birth"] },
      ]),
    );

    await screen.findByRole("heading", { level: 2, name: "Kind of record" });
    // nothing was dropped: the last request still carries both
    expect(searchSearch.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({
        apuSearchRequest: expect.objectContaining({
          filters: [
            { kind: FilterKind.Values, facet: PARENT, values: ["matrika"] },
            { kind: FilterKind.Values, facet: DEPENDENT, values: ["birth"] },
          ],
        }),
      }),
    );
  });
});
