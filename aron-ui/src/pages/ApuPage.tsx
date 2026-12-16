import {
  Button,
  makeStyles,
  mergeClasses,
  Spinner,
  Tab,
  TabList,
  Text,
  Tooltip,
  tokens,
} from "@fluentui/react-components";
import {
  Branch20Regular,
  Dismiss24Regular,
  Branch24Regular,
  Image24Regular,
  PanelLeftContractRegular,
  TextDescription20Regular,
  TextDescription24Regular,
} from "@fluentui/react-icons";
import {
  type CSSProperties,
  type ReactElement,
  useEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ApuType, ResponseError } from "../api/generated";
import ApuTree from "../apu/ApuTree";
import DescriptionBody from "../apu/description/DescriptionBody";
import ScanTeaser from "../apu/description/ScanTeaser";
import { ACTIONS_CONTAINER, DESCRIPTION_CONTAINER } from "../apu/description/descriptionLayout";
import RecordActions from "../apu/description/RecordActions";
import { useApuDetail } from "../apu/useApuDetail";
import DaoViewer, { VIEWER_INSET_LEFT } from "../dao/DaoViewer";
import { buildPages, initialPageIndex, pageFileId } from "../dao/pages";
import { AppBarActions, AppBarItems } from "../layout/AppBar";
import {
  APP_BAR_HEIGHT,
  APP_BAR_ITEM_WIDTH,
  APP_BAR_LABEL_TYPE,
  useAppBarItemStyles,
} from "../layout/appBarItem";
import { useAppChrome } from "../layout/AppChrome";
import BarDrawer from "../layout/BarDrawer";
import { usePageSidebar } from "../layout/swipe";
import {
  MEDIUM,
  SHORT,
  SIDE_BY_SIDE,
  STACKED,
  THREE_PANES,
  media,
} from "../layout/breakpoints";
import {
  rememberCollapsed,
  rememberWidth,
  storedCollapsed,
  storedWidth,
} from "../layout/paneMemory";
import Splitter, { GRAB_WIDTH } from "../layout/Splitter";
import useMediaQuery from "../layout/useMediaQuery";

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

/**
 * The tree separator's grab area beside a folded description, whose strip is
 * a button: up to the strip's icons, which stay the strip's to click.
 */
const FOLDED_NEIGHBOUR_GRAB_WIDTH = 12;
/** A foldable pane's header row: a small button with room around it, like the tree's. */
const PANE_HEADER_HEIGHT = "32px";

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
    // view at a time, picked in the phone's bar (AppBar), the tree a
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
  // a phone's scan has the screen above the phone's bar, shown or not: laid
  // out while the description shows, it is fitted and loaded before the
  // reader opens it, and nothing moves as it appears
  mobileViewer: {
    position: "fixed",
    top: 0,
    left: 0,
    // not right: 0 - the description's scrollbar, where the window shows one,
    // would make it narrower than once shown
    width: "100vw",
    bottom: `${APP_BAR_HEIGHT}px`,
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
  // the views to pick from, in the phone's bar (AppBar): each view a tab - an
  // icon over a short name
  mobileTabs: {
    flexGrow: 0,
    flexShrink: 1,
    minWidth: 0,
  },
  // Fluent lays a tab out as a grid, icon beside label: here one column
  // laid out as the bar's buttons are, so icons and names line up across it:
  // a tab's own padding would push its icon down towards its name
  mobileTab: {
    flexGrow: 1,
    flexBasis: 0,
    justifyItems: "center",
    alignContent: "center",
    rowGap: "2px",
    padding: 0,
    minWidth: 0,
    // the room Fluent reserves for a bold name is a second, hidden name, which
    // would make the tab wider than the bar's items; this Fluent has no
    // reserveSelectedTabSpace to turn it off
    "& .fui-Tab__content--reserved-space": {
      display: "none",
    },
  },
  mobileTabIcon: {
    gridColumn: "1",
    gridRow: "1",
  },
  mobileTabLabel: {
    gridColumn: "1",
    gridRow: "2",
    padding: 0,
    ...APP_BAR_LABEL_TYPE,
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
  // stacked, one view shows at a time and there is no width to drag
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
  // a row for the fold button alone, at its end; it does not scroll with the
  // text. There in every record, the button or not, so the title stands at
  // one height whether the description folds
  paneHeader: {
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    flexShrink: 0,
    boxSizing: "border-box",
    height: PANE_HEADER_HEIGHT,
    padding: `0 ${tokens.spacingHorizontalS}`,
  },
  // the record's actions in a row of their own under it, in line with the
  // text below. Above the scrolling text, so they stand at one place whatever
  // the record's name takes and however far the reader has scrolled. A narrow
  // description shows them as icons: the row is as wide as the description,
  // and a size container for its buttons (RecordActions) as the description
  // is for its rows.
  paneActions: {
    containerType: "inline-size",
    containerName: ACTIONS_CONTAINER,
    flexShrink: 0,
    paddingTop: 0,
    paddingLeft: tokens.spacingHorizontalXXXL,
    paddingRight: tokens.spacingHorizontalXXXL,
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
  // the previous record while the next one loads; the delay keeps a quick
  // answer from flickering
  loadingNext: {
    opacity: 0.5,
    transitionProperty: "opacity",
    transitionDuration: tokens.durationNormal,
    transitionDelay: "200ms",
  },
  // the description, the pane that scrolls when a record is long: its scroll
  // area runs to the window's edge, its scrollbar there rather than
  // mid-screen; the text inside keeps a readable measure (rootContent)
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
  // its pane's rows above stand in for most of the room there; the rest keeps
  // the record's actions off the text
  rootInPane: {
    [media(SIDE_BY_SIDE)]: {
      paddingTop: tokens.spacingVerticalL,
    },
  },
});

/** APU detail: server-assembled render model (breadcrumbs, parts, metadata sections). */
export default function ApuPage() {
  const styles = useStyles();
  const barItem = useAppBarItemStyles();
  const { t } = useTranslation();
  const { uuid } = useParams<{ uuid: string }>();
  const [treeWidth, setTreeWidth] = useState(() =>
    storedWidth(TREE_WIDTH_KEY, MIN_TREE_WIDTH, MAX_TREE_WIDTH, DEFAULT_TREE_WIDTH),
  );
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
  // The scan's page travels in the address as the `file` parameter, as on
  // the viewer's own page: a link to the record can name a page. A turned
  // page replaces the entry, so Back does not go through the scan's pages; a
  // phone opening the scan adds one, so Back returns to the description.
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const linkedFileId = searchParams.get("file");
  const scanOpenedHere = (location.state as { scanOpened?: boolean } | null)?.scanOpened === true;
  // the page the viewer is at, kept while the address does not name it: a
  // phone's description has no page in its address
  const [scanFileId, setScanFileId] = useState(linkedFileId);
  const setFileInAddress = (fileId: string | null, opensScan = false) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (fileId === null) {
          next.delete("file");
        } else {
          next.set("file", fileId);
        }
        return next;
      },
      opensScan ? { state: { scanOpened: true } } : { replace: true, state: location.state },
    );
  };
  const showPageInAddress = (fileId: string | undefined) => {
    if (fileId === undefined) {
      return;
    }
    setScanFileId(fileId);
    setFileInAddress(fileId);
  };
  // a link that names a page is a link to the scan
  const [mobileView, setMobileView] = useState<MobileView>(
    linkedFileId === null ? "description" : "scan",
  );
  const [treeDrawerOpen, setTreeDrawerOpen] = useState(false);
  // where the reader was in the description when they left it for the scan;
  // another record starts at its top
  const [descriptionScroll, setDescriptionScroll] = useState(0);
  const [shownUuid, setShownUuid] = useState(uuid);
  // Back and Forward move between the description and the scan: the view
  // follows the address. A record picked in the tree keeps the view it had.
  const addressNamesPage = linkedFileId !== null;
  const [addressNamedPage, setAddressNamedPage] = useState(addressNamesPage);
  if (shownUuid !== uuid) {
    setShownUuid(uuid);
    setScanFileId(linkedFileId);
    setAddressNamedPage(addressNamesPage);
    // Back to another record's scan: an address that names a page is the scan
    if (addressNamesPage) {
      setMobileView("scan");
    }
    setTreeDrawerOpen(false);
    setDescriptionScroll(0);
  } else if (addressNamedPage !== addressNamesPage) {
    setAddressNamedPage(addressNamesPage);
    setMobileView(addressNamesPage ? "scan" : "description");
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
  // the tree's sidebar holds the reader like a modal dialog, all but the bar
  // out of reach - a modal dialog would take the bar too
  const treeOverPage = mobileBar && recordHasTree && treeDrawerOpen;
  const pageInertProps = treeOverPage ? { inert: "" as const } : {};
  // a swipe to the right opens the tree, as its button in the bar does
  usePageSidebar(mobileBar && recordHasTree, treeDrawerOpen, setTreeDrawerOpen);
  // the scan has the whole screen above the bar; the description keeps the
  // frame around it
  // a phone held upright has the record's actions in a bar of their own above
  // the phone's bar, within the thumb's reach; held sideways two bars would
  // take too much of its height, and the actions stay in the description
  const short = useMediaQuery(SHORT);
  const actionsInBar = stacked && !short && !fillsFrame && record !== undefined;
  useAppChrome({
    top: !fillsFrame,
    footer: !fillsFrame,
    inert: treeOverPage,
    actionsRow: actionsInBar,
  });
  // the record's tabs, each as wide as one of the bar's items
  const viewCount = recordHasScan ? 2 : 1;
  const showMobileView = (view: MobileView) => {
    if (activeView === "description" && view !== "description") {
      setDescriptionScroll(window.scrollY);
    }
    setMobileView(view);
    setTreeDrawerOpen(false);
    // the address names the scan's page while the scan shows, and no page
    // while the description does
    if (view === "description") {
      // the way back to the description is the entry the scan was opened
      // from; a link straight to the scan has none
      if (scanOpenedHere) {
        void navigate(-1);
      } else {
        setFileInAddress(null);
      }
      return;
    }
    if (addressNamesPage) {
      return;
    }
    // no page turned yet: the viewer is at the page it starts with
    const scanPages = buildPages(record?.digitalObjects.find((dao) => dao.files.length > 0)?.files ?? []);
    const startingFileId =
      scanPages.length > 0 ? pageFileId(scanPages[initialPageIndex(scanPages, null)]) : undefined;
    const openedFileId = scanFileId ?? startingFileId;
    if (openedFileId !== undefined) {
      setScanFileId(openedFileId);
      setFileInAddress(openedFileId, true);
    }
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
        withActions={!descriptionColumn && !actionsInBar}
        scanTeaser={
          mobileBar &&
          embeddedDao !== undefined && (
            <ScanTeaser dao={embeddedDao} onOpen={() => showMobileView("scan")} />
          )
        }
        className={styles.rootContent}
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
      {/* keyed: the page stays between records, and the next record's scan
          must not begin at the page, or the failure, of the one before */}
      <DaoViewer
        key={embeddedDao.uuid}
        apuUuid={data.uuid}
        dao={embeddedDao}
        showOwnPageLink
        initialFileId={linkedFileId}
        onPageChange={showPageInAddress}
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
        // the bar's tree button is the sidebar's Close button too
        <BarDrawer
          label={t("apu.tree")}
          open={treeDrawerOpen}
          onClose={() => setTreeDrawerOpen(false)}
        >
          <ApuTree treePath={data.treePath} currentUuid={data.uuid} />
        </BarDrawer>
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
        {...pageInertProps}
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
            {descriptionFoldable &&
              collapseButton(t("apu.collapseDescription"), () => collapseDescription(true))}
          </div>
          {/* a key of its own: the description beside it is keyed by the record too */}
          <RecordActions
            key={`actions-${data.uuid}`}
            data={data}
            className={styles.paneActions}
          />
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
      {actionsInBar && (
        <AppBarActions>
          <RecordActions key={data.uuid} data={data} inBar />
        </AppBarActions>
      )}
      {mobileBar && (
        <AppBarItems>
          {/* the tree is no view: it opens over the one shown, and the same
              button closes it again */}
          {hasTree && (
            <Button
              appearance="transparent"
              icon={{
                children: treeDrawerOpen ? <Dismiss24Regular /> : <Branch24Regular />,
                className: barItem.icon,
              }}
              // the item's own size over the button's growing to fill one
              className={mergeClasses(barItem.button, barItem.item)}
              aria-haspopup="dialog"
              aria-expanded={treeDrawerOpen}
              aria-label={treeDrawerOpen ? t("apu.closeTree") : undefined}
              onClick={() => setTreeDrawerOpen(!treeDrawerOpen)}
            >
              {treeDrawerOpen ? t("apu.viewTreeClose") : t("apu.viewTree")}
            </Button>
          )}
          <TabList
            aria-label={t("apu.views")}
            className={styles.mobileTabs}
            // each tab as wide as one of the bar's items
            style={{ flexBasis: `${viewCount * APP_BAR_ITEM_WIDTH}px` }}
            selectedValue={activeView}
            onTabSelect={(_, tab) => showMobileView(tab.value as MobileView)}
          >
            {mobileTab("description", <TextDescription24Regular />, t("apu.viewDescription"))}
            {embeddedDao !== undefined && mobileTab("scan", <Image24Regular />, t("apu.viewScan"))}
          </TabList>
        </AppBarItems>
      )}
    </div>
  );
}
