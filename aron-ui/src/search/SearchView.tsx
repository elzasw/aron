import {
  Button,
  CounterBadge,
  Input,
  makeStyles,
  mergeClasses,
  Select,
  Spinner,
  Text,
  tokens,
} from "@fluentui/react-components";
import {
  Dismiss24Regular,
  Filter20Regular,
  Filter24Regular,
  FilterDismiss20Regular,
  Search20Regular,
} from "@fluentui/react-icons";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useApiLanguage } from "../i18n/useApiLanguage";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import { searchApi } from "../api/client";
import { apuNameQuery } from "../apu/apuName";
import {
  ApuType,
  type FacetDef,
  FacetDisplay,
  type FacetResult,
  type MenuItemCode,
  QueryMode,
  type SearchFilter,
  SortMode,
  TotalRelation,
  type TypeCount,
} from "../api/generated";
import { AppBarActions, AppBarItems } from "../layout/AppBar";
import { APP_BAR_LABEL_TYPE, useAppBarItemStyles } from "../layout/appBarItem";
import { useAppChrome } from "../layout/AppChrome";
import { PRIMARY_DARK, PRIMARY_MAIN } from "../layout/AppHeader";
import BarDrawer from "../layout/BarDrawer";
import { media, SHORT, SIDE_BY_SIDE, STACKED } from "../layout/breakpoints";
import { usePageSidebar } from "../layout/swipe";
import useMediaQuery from "../layout/useMediaQuery";
import { SECTIONS } from "../sections";
import AdvancedSearchDialog from "./AdvancedSearchDialog";
import AppliedFilters from "./AppliedFilters";
import FacetPanel from "./FacetPanel";
import {
  bucketLabel,
  dropInapplicable,
  facetHasData,
  facetIsApplicable,
  facetIsOffered,
  parseFilters,
  RELATED_FACET,
  serializeFilters,
  SUPPORTED_FACET_TYPES,
} from "./filters";
import Pagination from "./Pagination";
import RelatedChips from "./RelatedChips";
import ResultList from "./ResultList";
import ResultsBar from "./ResultsBar";

/** The width the filters and the results share on a wide screen - the old portal's. */
const CONTENT_MAX_WIDTH = "1200px";
/**
 * The room left at either side of the two: the page's padding, or what a
 * screen wider than the content leaves over, so the content stays in the
 * middle. Room inside the panes and not around the page - the results' pane
 * reaches the window's edge, and its scrollbar with it.
 */
const SIDE_ROOM = `max(${tokens.spacingHorizontalXXL}, calc((100% - ${CONTENT_MAX_WIDTH}) / 2))`;

const useStyles = makeStyles({
  root: {
    display: "flex",
    gap: tokens.spacingHorizontalXXL,
    padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalXXL}`,
    alignItems: "flex-start",
    // the old portal's grey (#f5f5f5) under the white panel and cards, down to
    // the footer however short the page is
    flexGrow: 1,
    backgroundColor: tokens.colorNeutralBackground3,
    // side by side the page fills the frame's leftover exactly (see AppLayout)
    // and the document does not scroll: the filters and the results each
    // scroll in their own pane. The page's padding moves into the panes - a
    // margin around the filters, a padding inside the results, which so scroll
    // from the page's top edge to its bottom one.
    [media(SIDE_BY_SIDE)]: {
      position: "absolute",
      inset: 0,
      gap: 0,
      padding: 0,
    },
    // narrow viewports stack the sidebar above the results
    "@media (max-width: 860px)": {
      flexDirection: "column",
      alignItems: "stretch",
      padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalM}`,
    },
  },
  sidebar: {
    width: "354px",
    boxSizing: "border-box",
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow2,
    padding: tokens.spacingHorizontalL,
    "@media (max-width: 860px)": {
      width: "auto",
    },
    // as tall as its filters, up to the page's height less the margin around
    // it; past that it scrolls. The results bring the space between the two.
    [media(SIDE_BY_SIDE)]: {
      margin: `${tokens.spacingVerticalXL} 0 ${tokens.spacingVerticalXL} ${SIDE_ROOM}`,
      maxHeight: `calc(100% - 2 * ${tokens.spacingVerticalXL})`,
      overflowY: "auto",
      position: "relative",
      // in a column of a limited height the facets would give up their height
      // instead of the column scrolling
      "> *": {
        flexShrink: 0,
      },
    },
  },
  searchRow: {
    display: "flex",
  },
  searchInput: {
    flexGrow: 1,
    borderTopRightRadius: "0",
    borderBottomRightRadius: "0",
  },
  searchButton: {
    backgroundColor: PRIMARY_DARK,
    color: "#ffffff",
    borderTopLeftRadius: "0",
    borderBottomLeftRadius: "0",
    flexShrink: 0,
    ":hover": {
      backgroundColor: PRIMARY_MAIN,
      color: "#ffffff",
    },
  },
  main: {
    flexGrow: 1,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    minWidth: "0",
    [media(SIDE_BY_SIDE)]: {
      alignSelf: "stretch",
      overflowY: "auto",
      // the pane's absolutely positioned content (the results' labels for
      // screen readers) is laid out against it and scrolls with it; against
      // the page it would stay put and make the document itself scroll
      position: "relative",
      flexBasis: 0,
      padding: `${tokens.spacingVerticalXL} ${SIDE_ROOM} ${tokens.spacingVerticalXL} ${tokens.spacingHorizontalXXL}`,
      "> *": {
        flexShrink: 0,
      },
    },
  },
  // focused programmatically after a page turn below the results - no ring for
  // a heading, as for the main region after a route change
  title: {
    ":focus": {
      outline: "none",
    },
  },
  status: {
    color: tokens.colorNeutralForeground3,
  },
  sortRow: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground3,
  },
  // a phone's sidebar of filters: they scroll, the closing button stays
  drawerFilters: {
    flexGrow: 1,
    minHeight: 0,
    overflowY: "auto",
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    padding: tokens.spacingHorizontalL,
    // in a column of a set height the buttons would give up their height to
    // the facets instead of the column scrolling
    "> *": {
      flexShrink: 0,
    },
  },
  drawerFooter: {
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalXS,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  // the search's outcome in the phone's bar, in the room between the filters'
  // button and the bar's end: two lines at most, in the bar's small type
  barStatus: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    alignSelf: "center",
    padding: `0 ${tokens.spacingHorizontalS}`,
    ...APP_BAR_LABEL_TYPE,
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
  },
  barStatusLine: {
    display: "block",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  // the bar's item keeps its width whatever stands beside it
  barButton: {
    flexShrink: 0,
  },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    border: 0,
  },
  // the number of filters applied, on the corner of the bar button's icon
  filterCountAnchor: {
    position: "relative",
    display: "inline-flex",
  },
  filterCount: {
    position: "absolute",
    top: "2px",
    right: "-10px",
    boxShadow: `0 0 0 2px ${PRIMARY_DARK}`,
  },
  // per-type counts of the general search: one chip per record type
  typeChips: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
  },
  chip: {
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusCircular,
    // white on the page's grey, as the cards are
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorBrandForegroundLink,
    fontSize: tokens.fontSizeBase200,
    textDecorationLine: "none",
    ":hover": {
      backgroundColor: tokens.colorNeutralBackground1,
      textDecorationLine: "underline",
    },
  },
});

/**
 * How far the results were scrolled, by history entry. Side by side they
 * scroll in a pane of their own, which the browser does not restore; stacked
 * they scroll with the document, which it restores too early - on the way
 * back the document is still the record's, with nothing to scroll.
 */
const resultsScroll = new Map<string, number>();

/**
 * URL `sort` values. Without one the request asks for the contract's AUTO -
 * relevance with a query, the section's configured default without - and the
 * answer names the order chosen, so the list shows the one the results are in.
 */
const SORT_OPTIONS = ["RELEVANCE", "NAME", "NAME_DESC", "DATE_ASC", "DATE_DESC"] as const;

/**
 * The part of a search answer that describes the whole matching set rather
 * than the page: the same for every page of one search, so it is kept apart
 * from the pages and asked for once.
 */
type SearchFacets = { facets: FacetResult[]; typeCounts: TypeCount[] };

/**
 * How long the facets of a search serve its further pages before a page turn
 * asks for them again. Every aggregation the server runs is behind them, so a
 * page turn within that time costs the hits alone.
 */
const FACETS_STALE_MS = 5 * 60 * 1000;

/**
 * The search experience of one portal section (apuType set) or of the general
 * search (/apu, no apuType), whose facets are the server's built-in ones -
 * dating, record type and relation - since no section configuration applies
 * across every record type. All state lives in the URL (q, p, s, f), so result
 * pages are shareable and survive reloads.
 */
export default function SearchView({ apuType, titleKey }: { apuType?: ApuType; titleKey: string }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();

  const query = params.get("q") ?? "";
  const page = Math.max(1, Number(params.get("p")) || 1);
  const size = Math.max(1, Math.min(100, Number(params.get("s")) || 10));
  const filterParam = params.get("f");
  const filters = useMemo(() => parseFilters(filterParam), [filterParam]);
  // unset = AUTO: the server picks relevance with a query, the section's default
  // without; a value that names no order (a hand-edited URL) counts as unset
  const requestedSort = params.get("sort") ?? "";
  const sortIsKnown = (SORT_OPTIONS as readonly string[]).includes(requestedSort);
  const sortParam = sortIsKnown ? requestedSort : "";
  const lang = useApiLanguage();
  const [queryInput, setQueryInput] = useState(query);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  // A phone has the filters in a sidebar opened from the phone's bar, as a
  // record has its tree: stacked above the results they would push every
  // result off the first screen. The search box stays with the results.
  const barItem = useAppBarItemStyles();
  const filtersInDrawer = useMediaQuery(STACKED);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  // however the sidebar closes, the focus returns to the button that opened it
  const closeFilters = () => {
    setFiltersOpen(false);
    filtersButtonRef.current?.focus();
  };
  // the sidebar holds the reader like a modal dialog, all but the bar out of
  // reach - a modal dialog would take the bar, and its closing button, too
  const filtersOverPage = filtersInDrawer && filtersOpen;
  const pageInertProps = filtersOverPage ? { inert: "" as const } : {};
  // a swipe to the right opens the filters, as their button in the bar does
  usePageSidebar(filtersInDrawer, filtersOpen, setFiltersOpen);
  // A phone held upright has the results' controls - the pages, the order,
  // the page size - in a bar of their own above the phone's bar, in reach
  // wherever the reader is in the list; held sideways two bars would take too
  // much of the screen's height, and the pagers stay with the results.
  const short = useMediaQuery(SHORT);
  const resultsInBar = filtersInDrawer && !short;
  useAppChrome({ top: true, footer: true, inert: filtersOverPage, actionsRow: resultsInBar });
  // the box follows the query in the URL (back/forward, shared link); adjusting
  // state during render costs one pass instead of an effect's cascade
  const [lastQuery, setLastQuery] = useState(query);
  if (query !== lastQuery) {
    setLastQuery(query);
    setQueryInput(query);
  }

  // without an apuType the server answers with the general search's built-in
  // facets, so this asks in both cases
  const facetDefs = useQuery({
    queryKey: ["facets", apuType, lang],
    queryFn: () => searchApi.searchGetFacets({ apuType, lang }),
    staleTime: Infinity,
  });

  // the facets and the type counts of the search: keyed by what defines the
  // matching set - not by the page, the page size or the sort, none of which
  // changes them. Never fetched on its own: the page request below brings them
  // along when this has none fresh enough and seeds this entry from its
  // answer, so a changed search costs one combined request, never two
  const queryClient = useQueryClient();
  const facetsKey = ["apu-facets", apuType, query, filterParam];
  const facets = useQuery<SearchFacets>({
    queryKey: facetsKey,
    queryFn: skipToken,
    staleTime: FACETS_STALE_MS,
    // the old search's facets stay on screen until the new one answers
    placeholderData: (previous) => previous,
  });

  const search = useQuery({
    queryKey: ["apu-search", apuType, query, filterParam, page, size, sortParam],
    queryFn: async () => {
      const kept = queryClient.getQueryState<SearchFacets>(facetsKey);
      const fresh =
        kept?.data !== undefined &&
        !kept.isInvalidated &&
        Date.now() - kept.dataUpdatedAt < FACETS_STALE_MS;
      const response = await searchApi.searchSearch({
        apuSearchRequest: {
          apuType,
          query: query || undefined,
          filters,
          from: (page - 1) * size,
          size,
          sort: sortParam ? (sortParam as SortMode) : undefined,
          // a page turn within a search the facets of which are in hand asks
          // for the hits alone
          facets: !fresh,
        },
      });
      if (response.facets !== undefined && response.typeCounts !== undefined) {
        queryClient.setQueryData<SearchFacets>(facetsKey, {
          facets: response.facets,
          typeCounts: response.typeCounts,
        });
      }
      return response;
    },
    placeholderData: (previous) => previous,
  });

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
    setParams(next);
  };
  const onFilters = (next: SearchFilter[]) =>
    update({ f: serializeFilters(next), p: null });
  const submitQuery = () => update({ q: queryInput.trim() || null, p: null });
  const onPage = (nextPage: number) => update({ p: nextPage > 1 ? String(nextPage) : null });
  const onSize = (nextSize: number) =>
    update({ s: nextSize !== 10 ? String(nextSize) : null, p: null });
  // relevance is only offered with a query, where it is the automatic order:
  // leaving the URL without one lets a later query-less view fall back to the
  // section's default
  const onSort = (sort: string) => update({ sort: sort === "RELEVANCE" ? null : sort, p: null });

  // The pager below the results leaves the reader at the end of a list that is
  // about to be replaced, so using it returns to the head of the results, as
  // the old portal did. The focus goes along: left on the pressed button, the
  // next Tab would pull the view straight back down. The pager above needs
  // neither - whoever uses it is there already.
  const titleRef = useRef<HTMLElement>(null);
  const showTop = () => titleRef.current?.scrollIntoView({ block: "start" });
  const toTop = () => {
    showTop();
    titleRef.current?.focus({ preventScroll: true });
  };

  // back from a record, the results are where the reader left them
  const location = useLocation();
  const navigationType = useNavigationType();
  const mainRef = useRef<HTMLDivElement>(null);
  const hasResults = search.data !== undefined;
  // stacked, the results scroll with the document
  const documentScrolls = filtersInDrawer;
  useEffect(() => {
    const keptScroll = resultsScroll.get(location.key);
    const isReturn = navigationType === "POP";
    if (!hasResults || !isReturn || keptScroll === undefined) {
      return;
    }
    if (documentScrolls) {
      window.scrollTo({ top: keptScroll });
    } else if (mainRef.current) {
      mainRef.current.scrollTop = keptScroll;
    }
  }, [hasResults, location.key, navigationType, documentScrolls]);
  // only once the results show, and after the effect above: until then the
  // document is short and its scroll is not the reader's
  useEffect(() => {
    if (!documentScrolls || !hasResults) {
      return;
    }
    const remember = () => resultsScroll.set(location.key, window.scrollY);
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, [documentScrolls, hasResults, location.key]);

  const resultOf = (code: string) => facets.data?.facets.find((f) => f.code === code);
  const hasActiveFilter = (code: string) => filters.some((f) => f.facet === code);
  // the label a value is displayed under, for a condition that names an option by
  // its label rather than its value: from the buckets that came with the search
  // response, else the name remembered when the reader picked the value (the
  // buckets hold the scope's most frequent values, which a selected one need not
  // be among - see apuName)
  const labelOf = (facetCode: string, value: string) =>
    bucketLabel(resultOf(facetCode), value) ??
    queryClient.getQueryData(apuNameQuery(value).queryKey);
  const isApplicable = (def: FacetDef) => facetIsApplicable(def, filters, labelOf);

  const shownSort = sortParam || search.data?.sort;
  // without a query nothing is ranked, so "best match" would be the name order
  // under another label - offered only when it is what the list shows
  const relevanceOffered = query !== "" || shownSort === "RELEVANCE";
  const sortOptions = SORT_OPTIONS.filter((option) => option !== "RELEVANCE" || relevanceOffered);

  // A facet that waits for another facet's selection loses its own constraint
  // when that selection goes: the reader removed what it stood on, so leaving it
  // applied would narrow the result for a reason nothing on screen explains.
  // Deferred until the search has answered, because the labels a condition may
  // match on arrive with it - dropping a filter is not something to do on a
  // guess.
  useEffect(() => {
    if (!facetDefs.data || !facets.data) {
      return;
    }
    const kept = dropInapplicable(facetDefs.data, filters, labelOf);
    if (kept.length !== filters.length) {
      update({ f: serializeFilters(kept), p: null });
    }
    // labelOf and update close over this render's data; the filter parameter and
    // the two responses are what can change the outcome
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facetDefs.data, facets.data, filterParam]);

  // what the live region below reports: the failure, the wait, or the outcome
  const totalShown = !search.isError && !search.isPending && search.data !== undefined;
  const total = Number(search.data?.total ?? 0);
  // a capped result names the least there is
  const totalIsFloor = search.data?.totalRelation === TotalRelation.Gte;
  const statusText = search.isError
    ? t("search.error")
    : search.isPending
      ? t("search.loading")
      : search.data
        ? t(totalIsFloor ? "search.totalMore" : "search.total", { count: search.data.total })
        : "";
  // switching section keeps what the reader has narrowed to - the query and every
  // filter, the relation constraint included (it is not bound to one section)
  const sectionParams = (() => {
    const next = new URLSearchParams();
    if (query) {
      next.set("q", query);
    }
    if (filterParam) {
      next.set("f", filterParam);
    }
    const serialized = next.toString();
    return serialized ? `?${serialized}` : "";
  })();

  // offered by default, or - the DETAIL case - because it carries a constraint
  // the reader has to be able to see and undo
  const visibleFacets = (facetDefs.data ?? []).filter(
    (def) =>
      // a facet whose conditions do not hold is not offered at all, whether or
      // not it carries a filter: the filter is on its way out (see the effect
      // above), and showing the panel meanwhile would say the constraint still
      // has ground under it
      isApplicable(def) &&
      facetIsOffered(def.display, hasActiveFilter(def.code)) &&
      SUPPORTED_FACET_TYPES.includes(def.type) &&
      (hasActiveFilter(def.code) || facetHasData(def, resultOf(def.code))),
  );
  // the advanced search is offered where it adds something: a facet the sidebar
  // does not show by itself. A section with none has everything in the sidebar
  // already, and so has the general search with its built-in facets.
  const hasDetailFacets = (facetDefs.data ?? []).some(
    (def) => def.display === FacetDisplay.Detail && SUPPORTED_FACET_TYPES.includes(def.type),
  );
  // the name says what the badge shows
  const filtersButtonName =
    filters.length > 0
      ? t("search.filtersActive", { count: filters.length })
      : t("search.filters");

  // the one action over all the filters; shown only while there is something
  // to clear, which also tells the reader that the results are narrowed
  const clearFiltersButton = filters.length > 0 && (
    <Button appearance="subtle" icon={<FilterDismiss20Regular />} onClick={() => onFilters([])}>
      {t("search.clearFilters")}
    </Button>
  );
  const filterControls = (
    <>
      {/* above the facets it acts on; a phone's sidebar has it at the bottom
          instead, where it stays in sight and under the thumb */}
      {!filtersInDrawer && clearFiltersButton}
      {/* a relation constraint is shown once: by the facet panel where that is
          offered, by chips where it is not (a section search, or a constraint
          an action elsewhere set before the definitions arrived) */}
      {!visibleFacets.some((def) => def.code === RELATED_FACET) && (
        <RelatedChips filters={filters} onFilters={onFilters} />
      )}
      {visibleFacets.map((def) => (
        <FacetPanel
          key={def.code}
          def={def}
          filters={filters}
          result={resultOf(def.code)}
          apuType={apuType}
          query={query}
          total={search.data ? Number(search.data.total) : undefined}
          onFilters={onFilters}
        />
      ))}
      {hasDetailFacets && (
        <Button icon={<Filter20Regular />} onClick={() => setAdvancedOpen(true)}>
          {t("search.advanced.open")}
        </Button>
      )}
    </>
  );
  // what the sidebar's closing button promises, once the search has answered
  const showResultsLabel =
    search.data !== undefined && !search.isPlaceholderData
      ? t("search.showResults", { count: Number(search.data.total) })
      : t("search.showResultsPending");

  return (
    <div className={styles.root} {...pageInertProps}>
      {filtersInDrawer && (
        <>
          <BarDrawer
            label={t("search.filters")}
            open={filtersOpen}
            onClose={closeFilters}
          >
            <div className={styles.drawerFilters}>{filterControls}</div>
            {/* the sidebar stays while the reader picks one filter after
                another; this takes them to what the filters left */}
            <div className={styles.drawerFooter}>
              {clearFiltersButton}
              <Button appearance="primary" onClick={closeFilters}>
                {showResultsLabel}
              </Button>
            </div>
          </BarDrawer>
          <AppBarItems>
            <Button
              ref={filtersButtonRef}
              appearance="transparent"
              icon={{
                children: filtersOpen ? (
                  <Dismiss24Regular />
                ) : (
                  <span className={styles.filterCountAnchor}>
                    <Filter24Regular />
                    {filters.length > 0 && (
                      <CounterBadge
                        count={filters.length}
                        size="small"
                        className={styles.filterCount}
                      />
                    )}
                  </span>
                ),
                className: barItem.icon,
              }}
              className={mergeClasses(barItem.button, barItem.item, styles.barButton)}
              aria-haspopup="dialog"
              aria-expanded={filtersOpen}
              aria-label={filtersOpen ? t("search.filtersClose") : filtersButtonName}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              {filtersOpen ? t("search.filtersCloseShort") : t("search.filters")}
            </Button>
            {/* what the filters have left, beside the button that sets them;
                for the eye only - the live region with the results announces it */}
            <span aria-hidden="true" className={styles.barStatus}>
              {totalShown ? (
                // always two lines, so the bar does not rearrange with the number
                <>
                  <span className={styles.barStatusLine}>
                    {totalIsFloor
                      ? t("search.totalLabelMore")
                      : t("search.totalLabel", { count: total })}
                  </span>
                  <span className={styles.barStatusLine}>
                    {t(totalIsFloor ? "search.totalCountMore" : "search.totalCount", {
                      count: total,
                    })}
                  </span>
                </>
              ) : (
                statusText
              )}
            </span>
          </AppBarItems>
        </>
      )}
      <div className={styles.sidebar}>
        <div className={styles.searchRow}>
          <Input
            className={styles.searchInput}
            value={queryInput}
            aria-label={t("search.sidebarPlaceholder")}
            placeholder={t("search.sidebarPlaceholder")}
            onChange={(_, data) => setQueryInput(data.value)}
            onKeyDown={(e) => e.key === "Enter" && submitQuery()}
          />
          <Button
            className={styles.searchButton}
            appearance="primary"
            icon={<Search20Regular />}
            aria-label={t("search.button")}
            title={t("search.button")}
            onClick={submitQuery}
          />
        </div>
        {!filtersInDrawer && filterControls}
        {advancedOpen && facetDefs.data && (
          <AdvancedSearchDialog
            defs={facetDefs.data}
            filters={filters}
            apuType={apuType}
            query={query}
            onApply={(next) => {
              onFilters(next);
              setAdvancedOpen(false);
            }}
            onClose={() => setAdvancedOpen(false)}
          />
        )}
      </div>
      <div
        ref={mainRef}
        className={styles.main}
        onScroll={(event) => resultsScroll.set(location.key, event.currentTarget.scrollTop)}
      >
        {/* Title3's own type takes no ref; this is what the preset is made of */}
        <Text
          as="h1"
          size={600}
          weight="semibold"
          ref={titleRef}
          tabIndex={-1}
          className={styles.title}
        >
          {t(titleKey)}
        </Text>
        <AppliedFilters
          filters={filters}
          defs={facetDefs.data ?? []}
          resultOf={resultOf}
          onFilters={onFilters}
        />
        {search.data && (
          <>
            {apuType === undefined && facets.data && facets.data.typeCounts.length > 0 && (
              <nav aria-label={t("search.typeCountsLabel")} className={styles.typeChips}>
                {facets.data.typeCounts.map((typeCount) => {
                  const section = SECTIONS[typeCount.apuType as unknown as MenuItemCode];
                  const label = `${t(`sections.${typeCount.apuType}`)} (${typeCount.count})`;
                  return section?.route ? (
                    <Link
                      key={typeCount.apuType}
                      to={`${section.route}${sectionParams}`}
                      className={styles.chip}
                    >
                      {label}
                    </Link>
                  ) : (
                    <span key={typeCount.apuType} className={styles.chip}>
                      {label}
                    </span>
                  );
                })}
              </nav>
            )}
            {resultsInBar ? (
              <AppBarActions>
                <ResultsBar
                  page={page}
                  size={size}
                  total={search.data.total}
                  // the list is replaced under a reader who may be anywhere in
                  // it; the focus stays on the bar, which has not moved
                  onPage={(nextPage) => {
                    onPage(nextPage);
                    showTop();
                  }}
                  onSize={(nextSize) => {
                    onSize(nextSize);
                    showTop();
                  }}
                  sort={shownSort}
                  sortOptions={sortOptions}
                  onSort={(sort) => {
                    onSort(sort);
                    showTop();
                  }}
                />
              </AppBarActions>
            ) : (
              <Pagination
                page={page}
                size={size}
                total={search.data.total}
                onPage={onPage}
                onSize={onSize}
                controls={
                  <div className={styles.sortRow}>
                    <label htmlFor="search-sort">{t("search.sortLabel")}</label>
                    <Select
                      id="search-sort"
                      value={shownSort}
                      onChange={(_, data) => onSort(data.value)}
                    >
                      {sortOptions.map((option) => (
                        <option key={option} value={option}>
                          {t(`search.sort.${option}`)}
                        </option>
                      ))}
                    </Select>
                  </div>
                }
              />
            )}
          </>
        )}
        {/* One live region, always mounted: filters and paging apply without a
            navigation, so the outcome (count, loading, failure) has to be
            announced rather than only redrawn - WCAG 4.1.3. */}
        <div role="status" aria-live="polite" className={styles.status}>
          {/* a phone shows it in its bar; here it is still what is announced */}
          <Text size={200} className={filtersInDrawer ? styles.srOnly : undefined}>
            {statusText}
          </Text>
          {search.data?.queryMode === QueryMode.Relaxed && (
            <div>
              <Text size={200}>{t("search.relaxed")}</Text>
            </div>
          )}
        </div>
        {search.data && <ResultList items={search.data.items} />}
        {/* the pager again where a reader who went through the page ends up. The
            sort stays above only: it was never below, and it reorders the whole
            list rather than moving within it */}
        {search.data && search.data.items.length > 0 && !resultsInBar && (
          <Pagination
            label={t("search.paginationBottom")}
            page={page}
            size={size}
            total={search.data.total}
            onPage={(nextPage) => {
              onPage(nextPage);
              toTop();
            }}
            onSize={(nextSize) => {
              onSize(nextSize);
              toTop();
            }}
          />
        )}
        {search.isPending && <Spinner />}
      </div>
    </div>
  );
}
