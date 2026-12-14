import {
  Button,
  type ButtonProps,
  makeStyles,
  mergeClasses,
  OverlayDrawer,
  Spinner,
  Subtitle2,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  TabList,
  Text,
  Title2,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  Archive16Regular,
  BuildingBank16Regular,
  Branch20Regular,
  Dismiss20Regular,
  Branch24Regular,
  Image24Regular,
  PanelLeftContractRegular,
  Search20Regular,
  TextDescription20Regular,
  TextDescription24Regular,
  TextQuote20Regular,
} from "@fluentui/react-icons";
import {
  type CSSProperties,
  type ReactElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link, useHref, useLinkClickHandler, useParams } from "react-router-dom";
import {
  type ApuDetail,
  ApuType,
  type DetailItem,
  type DigitalObjectInfo,
  DetailItemKind,
  JsonItem,
  LinkItem,
  RefItem,
  TextItem,
  UnitDateItem,
  type DetailPart,
  PartViewType,
  ResponseError,
} from "../api/generated";
import { useUiConfig } from "../api/useUiConfig";
import ApuTree from "../apu/ApuTree";
import CitationDialog from "../apu/CitationDialog";
import { citationIsOffered } from "../apu/citations";
import { useApuDetail } from "../apu/useApuDetail";
import DaoGallery from "../dao/DaoGallery";
import DaoViewer, { VIEWER_INSET_LEFT } from "../dao/DaoViewer";
import { useAppChrome } from "../layout/AppChrome";
import { MEDIUM, SIDE_BY_SIDE, STACKED, THREE_PANES, media } from "../layout/breakpoints";
import Splitter, { GRAB_WIDTH } from "../layout/Splitter";
import OrderButton from "../orders/OrderButton";
import useMediaQuery from "../layout/useMediaQuery";
import { relatedSearchUrl } from "../search/filters";

/**
 * The fund's reference to its archival-description tree root - rendered as a
 * standalone link above the parts, never as an ordinary item row (the old
 * portal's behavior; the render model keeps type codes exactly for such cases).
 */
const ARCHDESC_ROOT_REF = "ARCHDESC~ROOT~REF";

/** The fund a record belongs to and the institution keeping it - shown above the record's name. */
const FUND_REF = "FUND~REF";
const FUND_INSTITUTION_REF = "FUND~INST~REF";

/** References the page shows on their own, so the parts leave them out. */
const LIFTED_REFS = new Set([ARCHDESC_ROOT_REF, FUND_REF, FUND_INSTITUTION_REF]);

/**
 * How many values of one item code a part shows before the rest sits behind a
 * "show all" toggle. A fund's originators or an entity's relations can run to
 * hundreds; the old portal capped the visible list at ten and fetched the
 * rest on demand. The names now arrive with the detail, so only the display
 * is windowed - expanding costs no request.
 */
const INITIAL_ITEM_LIMIT = 10;

/**
 * Width of the tree pane: the reader drags the splitter, and the value travels
 * to the stylesheet as a custom property (see the `tree` rule) so the narrow
 * layout can still drop it. It is remembered because the fitting width is a
 * property of the reader's screen and their material, not of one record.
 */
const TREE_WIDTH_VAR = "--aron-tree-width";
const DEFAULT_TREE_WIDTH = 320;
const MIN_TREE_WIDTH = 200;
const MAX_TREE_WIDTH = 640;
const TREE_WIDTH_KEY = "aron.treeWidth";

/** Width of the description column beside an embedded viewer - the reader's, like the tree's. */
const DESCRIPTION_WIDTH_VAR = "--aron-description-width";
const DEFAULT_DESCRIPTION_WIDTH = 420;
const MIN_DESCRIPTION_WIDTH = 280;
const MAX_DESCRIPTION_WIDTH = 960;
const DESCRIPTION_WIDTH_KEY = "aron.descriptionWidth";

function storedWidth(key: string, min: number, max: number, fallback: number): number {
  try {
    const stored = Number(window.localStorage.getItem(key));
    return stored >= min && stored <= max ? stored : fallback;
  } catch {
    // storage can be unavailable (private mode, blocked cookies) - not fatal
    return fallback;
  }
}

function rememberWidth(key: string, width: number): void {
  try {
    window.localStorage.setItem(key, String(width));
  } catch {
    // a reader without storage simply starts from the default width again
  }
}

/**
 * A digitized record's three arrangements (the old portal's, on its md/lg
 * breakpoints; see layout/breakpoints.ts): stacked on a small screen; three
 * panes tree | viewer | description where they fit; between the two, tree
 * beside one right column with the viewer above the description - three panes
 * across would squeeze the viewer into a sliver, and a link instead of the scan
 * would break the rule that a digitized record shows its scan immediately.
 * Only the wide arrangement has a description column of its own, so this is
 * the one query the component needs; the others live in the styles alone.
 */
const THREE_PANE_QUERY = THREE_PANES;

/** Whether a pane is folded away (the old portal's triangles) - remembered like its width. */
const TREE_COLLAPSED_KEY = "aron.treeCollapsed";
const DESCRIPTION_COLLAPSED_KEY = "aron.descriptionCollapsed";

function storedCollapsed(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

function rememberCollapsed(key: string, collapsed: boolean): void {
  try {
    window.localStorage.setItem(key, String(collapsed));
  } catch {
    // a reader without storage simply starts expanded again
  }
}

/** The description as a size container, for rules that follow its own width. */
const DESCRIPTION_CONTAINER = "aron-description";
/** Wide enough for a label column beside values that still read as text. */
const WIDE_DESCRIPTION_MIN = 520;
const WIDE_DESCRIPTION = `@container ${DESCRIPTION_CONTAINER} (min-width: ${WIDE_DESCRIPTION_MIN}px)`;
const LABEL_COLUMNS = "minmax(160px, 240px) 1fr";
/** The described material's own text, set apart from the portal's labels; system fonts only, each with Czech glyphs. */
const VALUE_FONT = `Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, "Noto Serif", serif`;
/**
 * The tree separator's grab area beside a folded description, whose strip is
 * a button: up to the strip's icons, which stay the strip's to click.
 */
const FOLDED_NEIGHBOUR_GRAB_WIDTH = 12;
/** A foldable pane's header row: a small button with room around it, like the tree's. */
const PANE_HEADER_HEIGHT = "32px";
/** The phone's bar of views at the window's bottom. */
const MOBILE_BAR_HEIGHT = 56;

/** What a phone shows of a record, one at a time. */
type MobileView = "description" | "scan";

const useStyles = makeStyles({
  // Two panes filling the frame, each scrolling on its own (the old portal's
  // arrangement): the tree keeps its place while the description is read, and
  // the page itself never scrolls - a second, outer scrollbar would compete
  // with the panes' own.
  //
  // Positioned against the main region rather than flowing inside it. In flow,
  // the region is sized by this content and would have to be allowed to shrink
  // back below it, which is the same permission a long page needs in order to
  // grow - one rule cannot serve both. Positioned, this page contributes no
  // height at all, so the region keeps exactly the frame's leftover and every
  // page that flows normally is left alone.
  layout: {
    position: "absolute",
    inset: 0,
    display: "flex",
    alignItems: "stretch",
    // no padding and no gaps: tree and scan run flush to the window's edges and
    // to the separators, which keep the panes apart themselves; only the
    // description has room around it (root)
    //
    // small screens - narrow, or short as a phone held sideways - show one
    // view at a time, picked from a bar at the bottom (mobileBar), the tree a
    // sidebar over it. The description flows and the document scrolls, as one
    // long page does on a phone; the scan fills the frame (mobileFrame)
    [media(STACKED)]: {
      position: "static",
      flexDirection: "column",
      gap: tokens.spacingVerticalXL,
      padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalM}`,
    },
  },
  mobileFrame: {
    [media(STACKED)]: {
      position: "absolute",
      gap: 0,
      padding: 0,
    },
  },
  // the views not picked; JS decides, as the bar does
  mobileHidden: {
    display: "none",
  },
  // a phone's scan has the screen above the bar of views, shown or not: laid
  // out while the description shows, it is fitted and loaded before the
  // reader opens it, and nothing moves as it appears
  mobileViewer: {
    position: "fixed",
    top: 0,
    left: 0,
    // not right: 0 - the description's scrollbar, where the window shows one,
    // would make it narrower than once shown
    width: "100vw",
    bottom: `${MOBILE_BAR_HEIGHT}px`,
  },
  // out of sight, and so out of the accessibility tree and the tab order
  mobileStandby: {
    visibility: "hidden",
  },
  mobileReveal: {
    animationName: { from: { opacity: 0 }, to: { opacity: 1 } },
    animationDuration: tokens.durationFast,
    animationTimingFunction: tokens.curveDecelerateMid,
    "@media (prefers-reduced-motion: reduce)": {
      animationName: "none",
    },
  },
  // the views to pick from: fixed at the window's bottom, the frame keeping
  // room for it (AppChrome), each view a tab - an icon over a short name
  mobileBar: {
    position: "fixed",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    display: "flex",
    height: `${MOBILE_BAR_HEIGHT}px`,
    boxSizing: "border-box",
    backgroundColor: tokens.colorNeutralBackground1,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  // the views' share of the bar; each tab as wide as the tree's button
  mobileTabs: {
    flexBasis: 0,
  },
  // looks like a tab, opens the tree's sidebar
  mobileTreeButton: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    height: "100%",
    flexDirection: "column",
    rowGap: "2px",
    padding: 0,
    borderRadius: 0,
    fontWeight: tokens.fontWeightRegular,
  },
  mobileTreeIcon: {
    margin: 0,
  },
  // the tree fills the sidebar, scrolling inside it; a narrow phone keeps a
  // strip of the view beside it, which closes it when touched
  treeDrawer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    maxWidth: "85vw",
  },
  // for a screen reader, which cannot always reach the strip beside the
  // sidebar: out of sight until focused
  treeDrawerClose: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
    ":focus": {
      position: "static",
      width: "auto",
      height: "auto",
      overflow: "visible",
      clipPath: "none",
      margin: tokens.spacingVerticalS,
    },
  },
  // Fluent lays a tab out as a grid, icon beside label: here one column
  mobileTab: {
    flexGrow: 1,
    flexBasis: 0,
    justifyItems: "center",
    alignContent: "center",
    rowGap: "2px",
  },
  mobileTabIcon: {
    gridColumn: "1",
    gridRow: "1",
  },
  mobileTabLabel: {
    gridColumn: "1",
    gridRow: "2",
    padding: 0,
  },
  tree: {
    // the reader's width, kept as a custom property so the stacked layout below
    // can still override it - an inline width could not be overridden at all
    width: `var(${TREE_WIDTH_VAR}, ${DEFAULT_TREE_WIDTH}px)`,
    flexShrink: 0,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    // stretched to the pane row; the tree scrolls inside it
    minHeight: 0,
    // the tree's pinned rows stack among themselves, never above what the page
    // lays over the tree
    isolation: "isolate",
  },
  // stacked, the panes sit above each other and there is no width to drag
  splitter: {
    [media(STACKED)]: {
      display: "none",
    },
  },
  // a separator's grab area floats over the scan's left edge - the
  // description's with three panes, the tree's above the description: the scan
  // runs on under it, the viewer keeps its controls and its fit clear of it
  viewerAfterSeparator: {
    [media(SIDE_BY_SIDE)]: {
      [VIEWER_INSET_LEFT]: `${GRAB_WIDTH}px`,
    },
  },
  // a folded pane - only side by side; stacked, every pane always shows
  collapsedPane: {
    [media(SIDE_BY_SIDE)]: {
      display: "none",
    },
  },
  // the description's own column, with a header row like the tree's for the
  // pane's controls, above the scroll area
  descriptionPane: {
    display: "flex",
    flexDirection: "column",
    flexShrink: 0,
    minHeight: 0,
    width: `var(${DESCRIPTION_WIDTH_VAR}, ${DEFAULT_DESCRIPTION_WIDTH}px)`,
  },
  // the record's actions at the start, level with the text below, the fold
  // button at the end; room above, so the buttons do not hang from the pane's
  // edge, and below, so the scrolled text does not run up to them. A narrow
  // description shows the actions as icons; in the narrowest pane they can
  // still wrap, and the row grows.
  paneHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    columnGap: tokens.spacingHorizontalS,
    flexShrink: 0,
    boxSizing: "border-box",
    minHeight: PANE_HEADER_HEIGHT,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXXL}`,
  },
  paneActions: {
    paddingTop: 0,
    rowGap: tokens.spacingVerticalXS,
  },
  // folding happens only side by side; muted, as secondary to reading, until
  // the reader reaches for it
  foldButton: {
    color: tokens.colorNeutralForeground3,
    ":hover": {
      color: tokens.colorNeutralForeground2Hover,
    },
    [media(STACKED)]: {
      display: "none",
    },
  },
  // A folded pane leaves a thin strip in its place, the whole strip one button
  // bringing the pane back. The pane's icon, saying which pane comes back, sits
  // level with the header rows' icons. Stacked, nothing folds.
  foldedStrip: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    flexShrink: 0,
    // the header rows' padding plus the small button's own around its icon
    paddingTop: `calc(${tokens.spacingVerticalXS} + 2px)`,
    paddingBottom: 0,
    paddingLeft: tokens.spacingHorizontalSNudge,
    paddingRight: tokens.spacingHorizontalSNudge,
    // the width of a button, the padding outside it
    boxSizing: "content-box",
    width: "32px",
    border: "none",
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    // muted like the collapse buttons, both icons alike
    color: tokens.colorNeutralForeground3,
    font: "inherit",
    cursor: "pointer",
    ":hover": {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground2Hover,
    },
    ":active": {
      backgroundColor: tokens.colorNeutralBackground1Pressed,
    },
    ":focus-visible": {
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
      outlineOffset: "-2px",
    },
    [media(STACKED)]: {
      display: "none",
    },
  },
  foldedPaneIcon: {
    display: "flex",
  },
  // the description: the pane that scrolls when a record is long
  // the previous record while the next one loads; the delay keeps a quick
  // answer from flickering
  loadingNext: {
    opacity: 0.5,
    transitionProperty: "opacity",
    transitionDuration: tokens.durationNormal,
    transitionDelay: "200ms",
  },
  // the scroll area runs to the window's edge, its scrollbar there rather
  // than mid-screen; the text inside keeps a readable measure (rootContent)
  root: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    flexGrow: 1,
    minHeight: 0,
    overflowY: "auto",
    // the one pane with room around it, inside its own scroll area: the text
    // keeps its distance from the window's edges, the separators and the
    // scrollbar, while the panes around it run flush. Stacked, the page's own
    // padding gives that room. Above, as much as a foldable pane's header row:
    // the title stands at one height whether the description folds or not.
    [media(SIDE_BY_SIDE)]: {
      paddingTop: PANE_HEADER_HEIGHT,
      paddingBottom: tokens.spacingVerticalXXL,
      paddingLeft: tokens.spacingHorizontalXXXL,
      paddingRight: tokens.spacingHorizontalXXXL,
    },
    [media(STACKED)]: {
      overflowY: "visible",
    },
  },
  rootContent: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    maxWidth: "1000px",
    // its rows follow its own width (WIDE_DESCRIPTION); the panes around size
    // it, never its content
    containerType: "inline-size",
    containerName: DESCRIPTION_CONTAINER,
  },
  // a digitized record shows its scan immediately (the old portal's principle):
  // the viewer is the page's centerpiece and absorbs the free width...
  viewerPane: {
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    // stacked, it is a view of its own and fills the frame
    // in the middle arrangement it heads the right column, which scrolls as a
    // whole: the scan is on screen at once and the description starts below it
    [media(MEDIUM)]: {
      height: "70%",
      flexGrow: 0,
      flexShrink: 0,
    },
  },
  // the scan's room in a record without one, left empty
  vacantPane: {
    flexGrow: 1,
    minWidth: 0,
    backgroundColor: tokens.colorNeutralBackground3,
  },
  // viewer and description together: a flat part of the pane row (the three
  // panes and the stacked layout need no grouping), one scrolling column only
  // in the middle arrangement, where the viewer sits above the description
  rightColumn: {
    display: "contents",
    // no gap: the description's own padding keeps it off the scan
    [media(MEDIUM)]: {
      display: "flex",
      flexDirection: "column",
      flexGrow: 1,
      minWidth: 0,
      minHeight: 0,
      overflowY: "auto",
    },
  },
  // ...and the description becomes the column beside the tree (descriptionPane),
  // scrolling on its own, as wide as the reader drags its splitter (a custom
  // property, like the tree). Beside the tree in every record, so going from a
  // record with a scan to one without moves neither the tree nor the start of
  // the description.
  // below the viewer, the description is part of the column's scroll, not a
  // scroller of its own
  rootBelowViewer: {
    flexShrink: 0,
    overflowY: "visible",
    [media(SIDE_BY_SIDE)]: {
      paddingTop: tokens.spacingVerticalXL,
    },
  },
  // its pane's header row stands in for most of the room above; the rest keeps
  // the record's actions there off the text
  rootInPane: {
    [media(SIDE_BY_SIDE)]: {
      paddingTop: tokens.spacingVerticalL,
    },
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    ":hover": { textDecorationLine: "underline" },
  },
  header: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
  },
  fundHeader: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: tokens.spacingHorizontalL,
    rowGap: tokens.spacingVerticalXXS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  fundHeaderEntry: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalXS,
    color: tokens.colorNeutralForeground3,
  },
  fundHeaderIcon: {
    flexShrink: 0,
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: tokens.spacingHorizontalS,
    paddingTop: tokens.spacingVerticalXS,
  },
  part: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    paddingTop: tokens.spacingVerticalM,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  // While the description is narrow each label sits above its values, which
  // take the full width, where two rigid columns would squeeze them into a
  // sliver. Wide enough, labels and values align into two columns. Decided by
  // the description's own width, so every layout and every width the reader
  // drags follows one rule.
  items: {
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalL,
    margin: 0,
    [WIDE_DESCRIPTION]: {
      display: "grid",
      gridTemplateColumns: LABEL_COLUMNS,
      columnGap: tokens.spacingHorizontalL,
      rowGap: tokens.spacingVerticalS,
    },
  },
  // one label and its values; in the grid the row steps aside, so its label
  // and values are the grid's cells
  itemRow: {
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalXXS,
    [WIDE_DESCRIPTION]: {
      display: "contents",
    },
  },
  // collapsed GROUPED part: one line of part label + item-value summary,
  // aligned with the item grid so labels form one column
  groupedHeader: {
    display: "grid",
    gridTemplateColumns: "1fr",
    columnGap: tokens.spacingHorizontalL,
    [WIDE_DESCRIPTION]: {
      gridTemplateColumns: LABEL_COLUMNS,
    },
    alignItems: "baseline",
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
  },
  groupedSummary: {
    fontFamily: VALUE_FONT,
    fontWeight: tokens.fontWeightSemibold,
    overflowWrap: "anywhere",
  },
  groupedChevron: {
    marginLeft: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground3,
  },
  // in the label column, labels end against their values
  itemLabel: {
    color: tokens.colorNeutralForeground3,
    margin: 0,
    [WIDE_DESCRIPTION]: {
      textAlign: "end",
    },
  },
  itemValue: {
    margin: 0,
    fontFamily: VALUE_FONT,
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  // several values of one code: a list under one label rather than the label
  // repeated per value
  valueList: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    rowGap: tokens.spacingVerticalXXS,
  },
  // the "show all" toggle reads as a link in the value column, but it changes
  // what is on the page rather than where the reader is - so a button
  showAll: {
    background: "none",
    border: "none",
    padding: 0,
    marginTop: tokens.spacingVerticalXXS,
    cursor: "pointer",
    fontFamily: "inherit",
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorBrandForegroundLink,
    ":hover": { textDecorationLine: "underline" },
  },
  json: {
    margin: 0,
    padding: tokens.spacingVerticalS,
    backgroundColor: tokens.colorNeutralBackground2,
    overflowX: "auto",
    fontSize: tokens.fontSizeBase200,
  },
  // a structured value's table is wider than the value column on a phone or
  // beside a viewer; it scrolls inside its cell rather than widening the grid
  tableScroll: {
    maxWidth: "100%",
    overflowX: "auto",
  },
  tableCell: {
    verticalAlign: "top",
    // the producer separates a unit's name from its note with a line break
    whiteSpace: "pre-line",
  },
  fileList: {
    margin: 0,
    paddingLeft: tokens.spacingHorizontalXL,
  },
});

/**
 * The contract discriminates items by `kind`, each kind being its own model.
 * The generated subtypes inherit `kind` from the base (it is the discriminator,
 * not a field of theirs), so these predicates are what lets TypeScript narrow -
 * after them every branch sees only the fields its kind actually has.
 */
const isText = (item: DetailItem): item is TextItem => item.kind === DetailItemKind.Text;
const isUnitDate = (item: DetailItem): item is UnitDateItem => item.kind === DetailItemKind.Unitdate;
const isLink = (item: DetailItem): item is LinkItem => item.kind === DetailItemKind.Link;
const isRef = (item: DetailItem): item is RefItem => item.kind === DetailItemKind.Ref;
const isJson = (item: DetailItem): item is JsonItem => item.kind === DetailItemKind.Json;

/** Plain display text of an item - what a summary or a tooltip shows. */
function itemText(item: DetailItem): string {
  if (isText(item) || isUnitDate(item)) {
    return item.value;
  }
  if (isLink(item)) {
    return item.caption;
  }
  if (isRef(item)) {
    return item.ref.name;
  }
  // a structured (JSON) value has no one-line form; a summary leaves it out
  return "";
}

/**
 * The structured value the transfagent emits for a JSON item - its
 * "jsoncomponent": `{"type":"table","data":{"columns":[{"name":...}],
 * "rows":[["..."],...]}}`, cells matched to columns by position. It is the
 * only shape ever produced (EVIDENCE_UNIT in a fund's info part) and is
 * defined by the producer and the old portal alone; the API contract carries
 * the string raw. The check is a strict guard, not a cast, because the
 * producer lives outside this repository.
 */
interface JsonTable {
  columns: { name: string }[];
  rows: string[][];
}

function jsonTableOf(json: string): JsonTable | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const { type, data } = parsed as { type?: unknown; data?: unknown };
  if (type !== "table" || typeof data !== "object" || data === null) {
    return null;
  }
  const { columns, rows } = data as { columns?: unknown; rows?: unknown };
  const isColumn = (column: unknown): column is { name: string } =>
    typeof column === "object" &&
    column !== null &&
    typeof (column as { name?: unknown }).name === "string";
  const isRow = (row: unknown): row is string[] =>
    Array.isArray(row) && row.every((cell) => typeof cell === "string");
  if (!Array.isArray(columns) || !columns.every(isColumn)) {
    return null;
  }
  if (!Array.isArray(rows) || !rows.every(isRow)) {
    return null;
  }
  return { columns, rows };
}

/**
 * A JSON item: the producer's table when the value is one, otherwise the raw
 * string - the fallback the old portal had for anything it did not recognise.
 * The item label names the table (the row's term already shows it) so a
 * screen reader's table navigation has something to announce.
 */
function JsonValue({ item }: { item: JsonItem }) {
  const styles = useStyles();
  const table = useMemo(() => jsonTableOf(item.json), [item.json]);
  if (!table) {
    return <pre className={styles.json}>{item.json}</pre>;
  }
  return (
    <div className={styles.tableScroll}>
      <Table size="small" aria-label={item.label}>
        <TableHeader>
          <TableRow>
            {table.columns.map((column, index) => (
              <TableHeaderCell key={index}>{column.name}</TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {table.rows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {table.columns.map((_, columnIndex) => (
                <TableCell key={columnIndex} className={styles.tableCell}>
                  {row[columnIndex] ?? ""}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ItemValue({ item }: { item: DetailItem }) {
  const styles = useStyles();
  if (isRef(item)) {
    return (
      <Link to={`/apu/${item.ref.uuid}`} className={styles.link}>
        {item.ref.name}
      </Link>
    );
  }
  if (isLink(item)) {
    return (
      <a href={item.href} target="_blank" rel="noreferrer" className={styles.link}>
        {item.caption}
      </a>
    );
  }
  if (isJson(item)) {
    return <JsonValue item={item} />;
  }
  if (isUnitDate(item)) {
    // a single-valued dating carries its machine-readable form into the markup;
    // <time> has no range form, so an interval stays plain text
    return item.from !== undefined && (item.to === undefined || item.to === item.from) ? (
      <time dateTime={item.from}>{item.value}</time>
    ) : (
      <>{item.value}</>
    );
  }
  return <>{itemText(item)}</>;
}

/** The items of one code within a part, in the order the first of them appeared. */
interface ItemGroup {
  code: string;
  label: string;
  items: DetailItem[];
}

/**
 * Items of one code become one row - the old portal grouped by code too. The
 * server keeps items of a code together in practice (same view order), but
 * grouping here does not rely on it.
 */
function groupByCode(items: DetailItem[]): ItemGroup[] {
  const groups: ItemGroup[] = [];
  const byCode = new Map<string, ItemGroup>();
  for (const item of items) {
    let group = byCode.get(item.code);
    if (!group) {
      group = { code: item.code, label: item.label, items: [] };
      byCode.set(item.code, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/**
 * The value cell of one group: a single value plain, several as a list, and
 * past the limit the rest behind a toggle - "show all (N)" / "hide", as the old
 * portal worded it. The toggle is a disclosure over the list it extends.
 */
function GroupValues({ group }: { group: ItemGroup }) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (group.items.length === 1) {
    return <ItemValue item={group.items[0]} />;
  }
  const windowed = group.items.length > INITIAL_ITEM_LIMIT;
  const visible = open || !windowed ? group.items : group.items.slice(0, INITIAL_ITEM_LIMIT);
  return (
    <>
      <ul id={listId} className={styles.valueList}>
        {visible.map((item, index) => (
          <li key={index}>
            <ItemValue item={item} />
          </li>
        ))}
      </ul>
      {windowed && (
        <button
          type="button"
          className={styles.showAll}
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(!open)}
        >
          {open ? t("apu.hide") : t("apu.showAll", { count: group.items.length })}
        </button>
      )}
    </>
  );
}

function ItemRows({ groups }: { groups: ItemGroup[] }) {
  const styles = useStyles();
  return (
    <dl className={styles.items}>
      {groups.map((group) => (
        <div key={group.code} className={styles.itemRow}>
          <dt className={styles.itemLabel}>{group.label}</dt>
          <dd className={styles.itemValue}>
            <GroupValues group={group} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * One part of the detail. Follows the old portal's display rules: the part's
 * own textual value is never rendered (it only duplicates the items); items
 * of one code form one row; a GROUPED part collapses to one line - part label
 * plus a summary of its item values (references and structured values
 * excluded) - expandable to the full rows; a STANDALONE part with a single row
 * collapses to that label/value row without the part header.
 */
function Part({ part }: { part: DetailPart }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const items = part.items.filter((item) => !LIFTED_REFS.has(item.code));
  if (items.length === 0) {
    return null;
  }
  const groups = groupByCode(items);

  if (part.viewType === PartViewType.Grouped) {
    const summary = items
      .filter((item) => item.kind !== DetailItemKind.Ref && item.kind !== DetailItemKind.Json)
      .map(itemText)
      .join(" ");
    return (
      <section className={styles.part} aria-label={part.label}>
        <button
          type="button"
          className={styles.groupedHeader}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span className={styles.itemLabel}>{part.label}</span>
          <span className={styles.groupedSummary}>
            {summary}
            <span aria-hidden="true" className={styles.groupedChevron}>
              {open ? "▾" : "▸"}
            </span>
          </span>
        </button>
        {open && <ItemRows groups={groups} />}
      </section>
    );
  }

  const single = groups.length === 1;
  return (
    <section className={styles.part} aria-label={single ? groups[0].label : part.label}>
      {!single && <Subtitle2 as="h2">{part.label}</Subtitle2>}
      <ItemRows groups={groups} />
    </section>
  );
}

/** APU detail: server-assembled render model (breadcrumbs, parts, metadata sections). */
export default function ApuPage() {
  const styles = useStyles();
  const { t } = useTranslation();
  const { uuid } = useParams<{ uuid: string }>();
  const [treeWidth, setTreeWidth] = useState(() =>
    storedWidth(TREE_WIDTH_KEY, MIN_TREE_WIDTH, MAX_TREE_WIDTH, DEFAULT_TREE_WIDTH),
  );
  const [descriptionBody, setDescriptionBody] = useState<HTMLDivElement | null>(null);
  // the actions in the description's header row drop their labels when its rows
  // stack their labels
  const descriptionWide = useWideDescription(descriptionBody);
  const [descriptionWidth, setDescriptionWidth] = useState(() =>
    storedWidth(DESCRIPTION_WIDTH_KEY, MIN_DESCRIPTION_WIDTH, MAX_DESCRIPTION_WIDTH,
      DEFAULT_DESCRIPTION_WIDTH),
  );
  const [treeCollapsed, setTreeCollapsed] = useState(() => storedCollapsed(TREE_COLLAPSED_KEY));
  const [descriptionCollapsed, setDescriptionCollapsed] = useState(() =>
    storedCollapsed(DESCRIPTION_COLLAPSED_KEY),
  );
  const collapseTree = (collapsed: boolean) => {
    setTreeCollapsed(collapsed);
    rememberCollapsed(TREE_COLLAPSED_KEY, collapsed);
  };
  const collapseDescription = (collapsed: boolean) => {
    setDescriptionCollapsed(collapsed);
    rememberCollapsed(DESCRIPTION_COLLAPSED_KEY, collapsed);
  };
  // whether the description is a column of its own beside the viewer - a JS
  // decision, because it changes what is rendered (its header and splitter,
  // where the viewer goes), not only how it is laid out
  const threePanes = useMediaQuery(THREE_PANE_QUERY);
  // the same query the breadcrumb strip reads - one request, one truth. The
  // previous record stays while the next loads: a spinner in place of the page
  // would take the tree down with it, and the reader would lose their place in it
  const detail = useApuDetail(uuid, { keepPrevious: true });
  const isLoadingNext = detail.isPlaceholderData;

  // A phone shows one view of the record at a time, the description or the
  // scan. The tree is for finding a record: a sidebar over the view, gone
  // again once a record is picked, which then opens in the same view.
  const stacked = useMediaQuery(STACKED);
  const [mobileView, setMobileView] = useState<MobileView>("description");
  const [treeDrawerOpen, setTreeDrawerOpen] = useState(false);
  // where the reader was in the description when they left it for the scan;
  // another record starts at its top
  const [descriptionScroll, setDescriptionScroll] = useState(0);
  const [shownUuid, setShownUuid] = useState(uuid);
  if (shownUuid !== uuid) {
    setShownUuid(uuid);
    setTreeDrawerOpen(false);
    setDescriptionScroll(0);
  }
  const record = detail.data;
  const recordHasTree = record?.apuType === ApuType.ArchDesc;
  const recordHasScan = record?.digitalObjects.some((dao) => dao.files.length > 0) === true;
  const mobileBar = stacked && (recordHasTree || recordHasScan);
  // a record without a scan falls back to its description
  let activeView: MobileView | null = null;
  if (mobileBar) {
    activeView = mobileView === "scan" && recordHasScan ? "scan" : "description";
  }
  const fillsFrame = activeView === "scan";
  // the scan has the whole screen above the bar; the description keeps the
  // frame around it
  useAppChrome({
    top: !fillsFrame,
    footer: !fillsFrame,
    bottomInset: mobileBar ? MOBILE_BAR_HEIGHT : 0,
  });
  const showMobileView = (view: MobileView) => {
    if (activeView === "description" && view !== "description") {
      setDescriptionScroll(window.scrollY);
    }
    setMobileView(view);
  };
  // the scan's frame is one screen tall, so the document's scroll is lost on
  // the way there. Back in the description it scrolls to where it was, once
  // the frame around it - header, footer - is back as well.
  const previousViewRef = useRef(activeView);
  useEffect(() => {
    const backFromScan = previousViewRef.current === "scan" && activeView === "description";
    previousViewRef.current = activeView;
    if (!backFromScan) {
      return;
    }
    const frame = requestAnimationFrame(() => window.scrollTo(0, descriptionScroll));
    return () => cancelAnimationFrame(frame);
  }, [activeView, descriptionScroll]);

  if (detail.isPending) {
    return <Spinner className={styles.layout} />;
  }
  if (detail.isError) {
    const notFound =
      detail.error instanceof ResponseError && detail.error.response.status === 404;
    return (
      <div className={styles.layout}>
        <Text>{t(notFound ? "apu.notFound" : "apu.error")}</Text>
      </div>
    );
  }

  const data = detail.data;

  // the first digital object with content is embedded; any further ones stay
  // reachable through the gallery links in the description
  const embeddedDao = data.digitalObjects.find((dao) => dao.files.length > 0);
  const galleryDaos = data.digitalObjects.filter((dao) => dao !== embeddedDao);
  // the description is a column of its own only in the wide arrangement - in
  // every record there, as wide without a scan as with one, so moving between
  // records moves nothing
  const descriptionColumn = threePanes;
  // folded, the description leaves its room to the scan; without one there is
  // nothing to make room for
  const descriptionFoldable = descriptionColumn && embeddedDao !== undefined;
  const hasTree = data.apuType === ApuType.ArchDesc;
  const treeOpen = hasTree && !treeCollapsed;
  const descriptionFolded = descriptionFoldable && descriptionCollapsed;
  const scanHeadsColumn = embeddedDao !== undefined && !threePanes;
  // a separator's grab area lies over the scan's left edge unless a folded
  // pane's strip is its neighbour
  const viewerAfterSeparator = threePanes ? !descriptionFolded : treeOpen;

  const foldedStrip = (label: string, icon: ReactElement, onExpand: () => void) => (
    <Tooltip content={label} relationship="label" positioning={{ position: "after", align: "top" }}>
      <button type="button" className={styles.foldedStrip} onClick={onExpand}>
        <span aria-hidden="true" className={styles.foldedPaneIcon}>
          {icon}
        </span>
      </button>
    </Tooltip>
  );
  const collapseButton = (label: string, onCollapse: () => void) => (
    <Tooltip content={label} relationship="label">
      <Button
        appearance="subtle"
        size="small"
        icon={<PanelLeftContractRegular />}
        className={styles.foldButton}
        onClick={onCollapse}
      />
    </Tooltip>
  );

  // keyed by the record: the description is its own scroll area, and a new
  // element starts at its top - the reader never opens a record halfway down
  // because the previous one was scrolled
  const description = (
    // keyed by record: another one starts scrolled to its top
    <div
      key={data.uuid}
      className={mergeClasses(
        styles.root,
        scanHeadsColumn && styles.rootBelowViewer,
        descriptionColumn && styles.rootInPane,
        fillsFrame && styles.mobileHidden,
      )}
    >
      <DescriptionBody
        data={data}
        galleryDaos={galleryDaos}
        withActions={!descriptionColumn}
        className={styles.rootContent}
        bodyRef={setDescriptionBody}
      />
    </div>
  );

  // three panes: tree | description | scan; otherwise the scan heads the
  // description. Placed in the document where it shows, so the reading and
  // keyboard order is the visual one
  const viewer = embeddedDao !== undefined && (
    <div
      className={mergeClasses(
        styles.viewerPane,
        viewerAfterSeparator && styles.viewerAfterSeparator,
        mobileBar && styles.mobileViewer,
        mobileBar && activeView !== "scan" && styles.mobileStandby,
        activeView === "scan" && styles.mobileReveal,
      )}
    >
      {/* the title too while out of sight: it sets the room above the page */}
      <DaoViewer
        apuUuid={data.uuid}
        dao={embeddedDao}
        showOwnPageLink
        title={mobileBar ? data.name : undefined}
      />
    </div>
  );

  const mobileTab = (view: MobileView, icon: ReactElement, label: string) => (
    <Tab
      value={view}
      icon={{ children: icon, className: styles.mobileTabIcon }}
      content={{ className: styles.mobileTabLabel }}
      className={styles.mobileTab}
    >
      {label}
    </Tab>
  );

  return (
    <div
      className={mergeClasses(styles.layout, fillsFrame && styles.mobileFrame)}
      style={
        {
          [TREE_WIDTH_VAR]: `${treeWidth}px`,
          [DESCRIPTION_WIDTH_VAR]: `${descriptionWidth}px`,
        } as CSSProperties
      }
    >
      {hasTree && mobileBar && (
        <OverlayDrawer
          aria-label={t("apu.tree")}
          size="small"
          className={styles.treeDrawer}
          open={treeDrawerOpen}
          onOpenChange={(_, drawer) => setTreeDrawerOpen(drawer.open)}
        >
          {/* closed by a tap beside it or Esc */}
          <ApuTree treePath={data.treePath} currentUuid={data.uuid} />
          <Button
            appearance="subtle"
            icon={<Dismiss20Regular />}
            className={styles.treeDrawerClose}
            onClick={() => setTreeDrawerOpen(false)}
          >
            {t("apu.closeTree")}
          </Button>
        </OverlayDrawer>
      )}
      {hasTree && !mobileBar && (
        <>
          {/* folded, the pane stays in the document */}
          <aside className={mergeClasses(styles.tree, treeCollapsed && styles.collapsedPane)}>
            <ApuTree
              treePath={data.treePath}
              currentUuid={data.uuid}
              headerActions={collapseButton(t("apu.collapseTree"), () => collapseTree(true))}
            />
          </aside>
          {/* a folded pane has no width to adjust, only its strip */}
          {treeCollapsed ? (
            foldedStrip(t("apu.expandTree"), <Branch20Regular />, () => collapseTree(false))
          ) : (
            <Splitter
              label={t("apu.treeWidth")}
              value={treeWidth}
              min={MIN_TREE_WIDTH}
              max={MAX_TREE_WIDTH}
              onChange={setTreeWidth}
              onCommit={(width) => rememberWidth(TREE_WIDTH_KEY, width)}
              grabWidth={descriptionFolded ? FOLDED_NEIGHBOUR_GRAB_WIDTH : undefined}
              className={styles.splitter}
            />
          )}
        </>
      )}
      <div
        className={mergeClasses(styles.rightColumn, isLoadingNext && styles.loadingNext)}
        aria-busy={isLoadingNext}
      >
      {!threePanes && viewer}
      {descriptionColumn ? (
        <div
          className={mergeClasses(
            styles.descriptionPane,
            descriptionFolded && styles.collapsedPane,
          )}
        >
          <div className={styles.paneHeader}>
            <RecordActions
              key={data.uuid}
              data={data}
              className={styles.paneActions}
              labelled={descriptionWide}
            />
            {descriptionFoldable &&
              collapseButton(t("apu.collapseDescription"), () => collapseDescription(true))}
          </div>
          {description}
        </div>
      ) : (
        description
      )}
      {descriptionColumn &&
        (descriptionFolded ? (
          foldedStrip(t("apu.expandDescription"), <TextDescription20Regular />, () =>
            collapseDescription(false),
          )
        ) : (
          <Splitter
            label={t("apu.descriptionWidth")}
            value={descriptionWidth}
            min={MIN_DESCRIPTION_WIDTH}
            max={MAX_DESCRIPTION_WIDTH}
            onChange={setDescriptionWidth}
            onCommit={(width) => rememberWidth(DESCRIPTION_WIDTH_KEY, width)}
            className={styles.splitter}
          />
        ))}
      {threePanes && (embeddedDao !== undefined ? viewer : <div className={styles.vacantPane} />)}
      </div>
      {mobileBar && (
        <div className={styles.mobileBar}>
          {/* the tree is no view: it opens over the one shown */}
          {hasTree && (
            <Button
              appearance="transparent"
              icon={{ children: <Branch24Regular />, className: styles.mobileTreeIcon }}
              className={styles.mobileTreeButton}
              aria-haspopup="dialog"
              aria-expanded={treeDrawerOpen}
              onClick={() => setTreeDrawerOpen(true)}
            >
              {t("apu.viewTree")}
            </Button>
          )}
          <TabList
            aria-label={t("apu.views")}
            className={styles.mobileTabs}
            style={{ flexGrow: embeddedDao !== undefined ? 2 : 1 }}
            // the room Fluent reserves for a bold label is a second label in
            // the grid; the tabs are wide enough without it
            reserveSelectedTabSpace={false}
            selectedValue={activeView}
            onTabSelect={(_, tab) => showMobileView(tab.value as MobileView)}
          >
            {mobileTab("description", <TextDescription24Regular />, t("apu.viewDescription"))}
            {embeddedDao !== undefined && mobileTab("scan", <Image24Regular />, t("apu.viewScan"))}
          </TabList>
        </div>
      )}
    </div>
  );
}

/** The fund first, then the institution keeping it, each a link to its own page. */
function FundHeader({ references }: { references: RefItem[] }) {
  const styles = useStyles();
  return (
    <div className={styles.fundHeader}>
      {references.map((item) => {
        const Icon = item.code === FUND_REF ? Archive16Regular : BuildingBank16Regular;
        return (
          <span key={`${item.code}-${item.ref.uuid}`} className={styles.fundHeaderEntry}>
            <Icon className={styles.fundHeaderIcon} />
            {/* the icon tells a sighted reader which is which; the server's label
                tells everyone else, and shows on hover or focus. Fluent hides a
                tooltip that sticks out of its target's scroller, which the top
                row's would - so it flips below while there is no room above */}
            <Tooltip
              content={item.label}
              relationship="description"
              positioning={{ position: "above", flipBoundary: "clippingParents" }}
            >
              <Link to={`/apu/${item.ref.uuid}`} className={styles.link}>
                {item.ref.name}
              </Link>
            </Tooltip>
          </span>
        );
      })}
    </div>
  );
}

/**
 * What the reader can do with the record: find related records, cite it, order
 * it. Each is named with the record, so it reads right wherever it stands.
 */
/**
 * Whether the description is wide (WIDE_DESCRIPTION), for what lies outside it
 * and so cannot ask the container query. A hidden description has no width and
 * keeps its last answer.
 */
function useWideDescription(body: HTMLDivElement | null): boolean {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    if (body === null) {
      return;
    }
    const measure = () => {
      const style = getComputedStyle(body);
      const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      // the content box, as the container query measures it
      const width = body.clientWidth - padding;
      if (width > 0) {
        setWide(width >= WIDE_DESCRIPTION_MIN);
      }
    };
    measure();
    // rendered before the browser paints, in the same frame as the container
    // query switches the description - never a frame of the other layout
    const observer = new ResizeObserver(() => flushSync(measure));
    observer.observe(body);
    return () => observer.disconnect();
  }, [body]);
  return wide;
}

/** A record action: labelled, or only its icon with the label in a tooltip. */
function ActionButton({ label, labelled, ...props }: ButtonProps & { label: string; labelled: boolean }) {
  if (labelled) {
    return <Button {...props}>{label}</Button>;
  }
  // the button keeps its own accessible name, the tooltip is for the eye
  return (
    <Tooltip content={label} relationship="inaccessible" positioning="below">
      <Button {...props} />
    </Tooltip>
  );
}

function RecordActions({
  data,
  className,
  labelled = true,
}: {
  data: ApuDetail;
  className?: string;
  /** Whether the actions show their labels; the order's always does - the record's call to action. */
  labelled?: boolean;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const [citationOpen, setCitationOpen] = useState(false);
  // which record types this deployment can cite (cached with the rest of the config)
  const { data: uiConfig } = useUiConfig();
  const related = relatedSearchUrl(data.uuid);
  const relatedHref = useHref(related);
  const openRelated = useLinkClickHandler<HTMLAnchorElement>(related);
  return (
    <div className={mergeClasses(styles.actions, className)}>
      {/* a navigation, so a real link that opens in a new tab too - drawn as a
          button like its neighbours; in this tab the router moves, no reload */}
      <ActionButton
        as="a"
        href={relatedHref}
        onClick={openRelated}
        icon={<Search20Regular />}
        aria-label={t("apu.findRelatedFor", { name: data.name })}
        label={t("apu.findRelated")}
        labelled={labelled}
      />
      {/* offered only where the deployment has a citation form for this
          record type, so the reader is never offered one that cannot be
          produced; it opens a dialog, so a button rather than a link */}
      {citationIsOffered(uiConfig?.citations, data.apuType) && (
        <ActionButton
          icon={<TextQuote20Regular />}
          aria-label={t("citation.createFor", { name: data.name })}
          onClick={() => setCitationOpen(true)}
          label={t("citation.create")}
          labelled={labelled}
        />
      )}
      {/* the server says which records can be ordered (the rule may rest on
          items that are not displayed); the deployment flag also hides the
          action while the configuration is still on its way */}
      {uiConfig?.orders === true && data.orderable === true && (
        <OrderButton uuid={data.uuid} name={data.name} />
      )}
      {citationOpen && <CitationDialog uuid={data.uuid} onClose={() => setCitationOpen(false)} />}
    </div>
  );
}

/** The record's description: its header and parts. */
function DescriptionBody({
  data,
  galleryDaos,
  withActions,
  className,
  bodyRef,
}: {
  data: ApuDetail;
  /** The digital objects not embedded in the viewer, offered as links. */
  galleryDaos: DigitalObjectInfo[];
  /** Whether the record's actions go under its name - unless its pane's header row has them. */
  withActions: boolean;
  className: string;
  /** Receives the description's element, the container its width rules follow. */
  bodyRef?: (element: HTMLDivElement | null) => void;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const references = data.parts.flatMap((part) => part.items).filter(isRef);
  const archdescRoot = references.find((item) => item.code === ARCHDESC_ROOT_REF);
  const holding = [
    ...references.filter((item) => item.code === FUND_REF),
    ...references.filter((item) => item.code === FUND_INSTITUTION_REF),
  ];

  return (
    <div ref={bodyRef} className={className}>
      <header className={styles.header}>
        {holding.length > 0 && <FundHeader references={holding} />}
        <Title2 as="h1">{data.name}</Title2>
        {data.description && <Text size={400}>{data.description}</Text>}
        {withActions && <RecordActions data={data} />}
        {archdescRoot && (
          <Link to={`/apu/${archdescRoot.ref.uuid}`} className={styles.link}>
            {archdescRoot.label}
          </Link>
        )}
      </header>
      {data.parts.map((part, index) => (
        <Part key={`${part.code}-${index}`} part={part} />
      ))}
      {data.attachments.length > 0 && (
        <section className={styles.part} aria-label={t("apu.attachments")}>
          <Subtitle2 as="h2">{t("apu.attachments")}</Subtitle2>
          <ul className={styles.fileList}>
            {data.attachments.map((attachment, index) => (
              <li key={index}>
                {/* the server built the URL (or withheld it); ?download=true asks for attachment disposition */}
                {attachment.file?.url !== undefined ? (
                  <a
                    href={`${attachment.file.url}?download=true`}
                    download={attachment.name}
                    className={styles.link}
                  >
                    {attachment.name}
                  </a>
                ) : (
                  <Text>{attachment.name}</Text>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {galleryDaos.length > 0 && (
        <section className={styles.part} aria-label={t("apu.digitalObjects")}>
          <Subtitle2 as="h2">{t("apu.digitalObjects")}</Subtitle2>
          <DaoGallery apuUuid={data.uuid} objects={galleryDaos} />
        </section>
      )}
    </div>
  );
}
