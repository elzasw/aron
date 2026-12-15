import { Text, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { type RefObject, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DigitalObjectInfo, TextRun } from "../api/generated";
import { serverContextPath } from "../serverContext";
import { STACK_MAX_WIDTH, STACKED, media } from "../layout/breakpoints";
import { NO_SWIPE_ATTRIBUTE } from "../layout/swipe";
import useMediaQuery from "../layout/useMediaQuery";
import PageBackdrop from "./PageBackdrop";
import PageControls from "./PageControls";
import OsdViewport, {
  NO_MARGINS,
  type OsdSource,
  type OsdViewportHandle,
  type ViewportMargins,
} from "./OsdViewport";
import ThumbnailRail from "./ThumbnailRail";
import { NEUTRAL_ADJUSTMENTS, type ImageAdjustments } from "./ImageSettings";
import ViewerToolbar from "./ViewerToolbar";
import { buildPages, initialPageIndex, pageFileId, type DaoPage } from "./pages";
import useFullscreen from "./useFullscreen";

/** The controls' ground over the scan: the viewer's grey, letting the page show through. */
const LAYER_GROUND = `color-mix(in srgb, ${tokens.colorNeutralBackground3} 85%, transparent)`;

/**
 * How far a host's own floating controls - a splitter's grab area - reach over
 * the viewer from its left: a custom property the host sets on an ancestor.
 * The viewer's controls keep clear of them; the scan runs on under them and is
 * fitted as if they were not there - a thin grab area is no reason to shrink it.
 */
export const VIEWER_INSET_LEFT = "--aron-viewer-inset-left";
const insetLeft = `var(${VIEWER_INSET_LEFT}, 0px)`;

const useStyles = makeStyles({
  // fills whatever pane hosts it - the record page's middle column or the
  // viewer page's frame; the host owns the height.
  //
  // The canvas fills all of it and the toolbar and the page list float on it:
  // a moved page slides under them instead of being cut off at an edge that
  // nothing marks. The page is still fitted into the part they leave free
  // (OsdViewport's margins).
  root: {
    position: "relative",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    minWidth: 0,
    // one grey ground under toolbar, page list and canvas, so the viewer reads
    // as one surface rather than a canvas framed in white
    backgroundColor: tokens.colorNeutralBackground3,
    // Fluent's subtle buttons hover in exactly this grey - the toolbar's would
    // show no hover at all, so here they take the grey's own hover shade
    "--colorSubtleBackgroundHover": tokens.colorNeutralBackground3Hover,
    // as the browser's fullscreen element it has no host, and none of the
    // host's controls over it (the ground above also hides the black backdrop)
    ":fullscreen": {
      [VIEWER_INSET_LEFT]: "0px",
    },
  },
  // the controls float over the scan in bubbles, clear of the viewer's edges
  // and of a host's controls there; the free space around them lets the
  // pointer through to the canvas
  bubble: {
    backgroundColor: LAYER_GROUND,
    backdropFilter: "blur(6px)",
    borderRadius: tokens.borderRadiusXLarge,
    boxShadow: tokens.shadow4,
    padding: tokens.spacingHorizontalXS,
    pointerEvents: "auto",
  },
  // one small line above the toolbar, centred like it; a long name ends in an
  // ellipsis rather than taking a second line from the scan
  title: {
    width: "fit-content",
    maxWidth: "calc(100% - 8px)",
    boxSizing: "border-box",
    margin: "4px auto 0",
    paddingLeft: tokens.spacingHorizontalS,
    paddingRight: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    fontWeight: tokens.fontWeightSemibold,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  // the layers above the canvas; later in the document than the canvas would
  // be, so the tab order stays toolbar, page list, canvas
  toolbarLayer: {
    position: "relative",
    zIndex: 1,
    paddingTop: tokens.spacingVerticalXS,
    paddingLeft: `calc(${insetLeft} + ${tokens.spacingHorizontalXS})`,
    paddingRight: tokens.spacingHorizontalXS,
    pointerEvents: "none",
    // on a phone the toolbar is at the viewer's bottom, within the thumb's
    // reach; still first in the document and the tab order
    [media(STACKED)]: {
      order: 1,
      paddingTop: 0,
      paddingBottom: tokens.spacingVerticalXS,
    },
  },
  // the name stays at the top, wherever the toolbar is
  titleLayer: {
    position: "relative",
    zIndex: 1,
    paddingTop: tokens.spacingVerticalXS,
    paddingLeft: `calc(${insetLeft} + ${tokens.spacingHorizontalXS})`,
    paddingRight: tokens.spacingHorizontalXS,
    pointerEvents: "none",
  },
  content: {
    position: "relative",
    zIndex: 1,
    display: "flex",
    flexGrow: 1,
    minHeight: 0,
    // the free part lets the pointer through to the canvas below
    pointerEvents: "none",
  },
  // the page list at the right edge: first in the document, after the toolbar,
  // as its page controls continue the toolbar's
  railLayer: {
    order: 1,
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
    paddingTop: "4px",
    paddingBottom: tokens.spacingVerticalS,
    paddingRight: tokens.spacingHorizontalS,
    // measured with the list: the fitted page keeps this gap from it
    paddingLeft: tokens.spacingHorizontalS,
  },
  // as tall as the list, at most the height there is - then the list scrolls
  railBubble: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    rowGap: tokens.spacingVerticalXS,
    minHeight: 0,
  },
  // the part of the canvas left free: what the corner chips sit in
  stage: {
    position: "relative",
    flexGrow: 1,
    minWidth: 0,
  },
  canvas: {
    position: "absolute",
    inset: 0,
    zIndex: 0,
  },
  // the corner chip (the old portal's manner): a fixed translucent-dark ground,
  // so its contrast never depends on the scan underneath, and no row of the
  // working area is spent on it
  overlay: {
    position: "absolute",
    zIndex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    color: "#ffffff",
    padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusSmall,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    maxWidth: "70%",
  },
  // bottom left, away from the page list's corner
  footerOverlay: {
    pointerEvents: "auto",
    bottom: tokens.spacingVerticalS,
    left: `calc(${insetLeft} + ${tokens.spacingHorizontalS})`,
    display: "flex",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
  },
  footerLink: {
    color: "#ffffff",
    textDecorationLine: "underline",
  },
  footerImage: {
    height: "20px",
    display: "block",
  },
  footerSeparator: {
    paddingLeft: tokens.spacingHorizontalXS,
    paddingRight: tokens.spacingHorizontalXS,
  },
  // the slot of a page with nothing to render: named download instead of a canvas
  downloadCard: {
    pointerEvents: "auto",
    height: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.spacingVerticalS,
    textAlign: "center",
    padding: tokens.spacingHorizontalXL,
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: "none",
    ":hover": { textDecorationLine: "underline" },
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
});

/** One configured sentence: links travel inside it, so runs render as anchors. */
function Runs({ runs, linkClassName }: { runs: TextRun[]; linkClassName: string }) {
  return (
    <span>
      {runs.map((run, index) =>
        run.url !== undefined ? (
          <a key={index} href={run.url} className={linkClassName}>
            {run.text}
          </a>
        ) : (
          <span key={index}>{run.text}</span>
        ),
      )}
    </span>
  );
}

/**
 * How far the controls reach over the canvas: the toolbar from the top - on a
 * phone from the bottom, the name alone at the top - and the page list from
 * the right. Measured, as they follow their content and the list is hidden on
 * a phone.
 */
function useCoveredMargins(
  rootRef: RefObject<HTMLDivElement | null>,
  toolbarRef: RefObject<HTMLDivElement | null>,
  railRef: RefObject<HTMLDivElement | null>,
  titleRef: RefObject<HTMLDivElement | null>,
  active: boolean,
  railShown: boolean,
  titled: boolean,
): ViewportMargins {
  const [margins, setMargins] = useState(NO_MARGINS);
  useEffect(() => {
    const root = rootRef.current;
    const toolbar = toolbarRef.current;
    const rail = railRef.current;
    const title = titleRef.current;
    const canMeasure = active && root !== null && toolbar !== null && typeof ResizeObserver !== "undefined";
    if (!canMeasure) {
      return;
    }
    const measure = () => {
      const rootBox = root.getBoundingClientRect();
      const toolbarBox = toolbar.getBoundingClientRect();
      // where the stylesheet put the toolbar, read off the layout
      const toolbarAtBottom = toolbarBox.top - rootBox.top > rootBox.bottom - toolbarBox.bottom;
      const topEdge = toolbarAtBottom ? title : toolbar;
      const top =
        topEdge !== null ? Math.round(topEdge.getBoundingClientRect().bottom - rootBox.top) : 0;
      const bottom = toolbarAtBottom ? Math.round(rootBox.bottom - toolbarBox.top) : 0;
      const right = rail !== null ? Math.round(rootBox.right - rail.getBoundingClientRect().left) : 0;
      // the same object while nothing moved: OsdViewport refits on a new one
      setMargins((current) => {
        const unchanged =
          current.top === top && current.right === right && current.bottom === bottom;
        return unchanged ? current : { ...NO_MARGINS, top, right, bottom };
      });
    };
    const observer = new ResizeObserver(measure);
    for (const element of [root, toolbar, rail, title]) {
      if (element !== null) {
        observer.observe(element);
      }
    }
    return () => observer.disconnect();
  }, [rootRef, toolbarRef, railRef, titleRef, active, railShown, titled]);
  return margins;
}

/** The current page's OpenSeadragon source, or null when there is nothing to render. */
function pageSource(page: DaoPage): OsdSource | null {
  if (page.kind === "deepZoom" && page.tile?.dziUrl !== undefined) {
    return page.tile.dziUrl;
  }
  if (page.kind === "image" && page.published?.url !== undefined) {
    return { type: "image", url: page.published.url };
  }
  return null;
}

/** The routed viewer page's URL of one page, relative to the router. */
export function viewerUrl(apuUuid: string, daoUuid: string, fileId: string | undefined): string {
  return `/apu/${apuUuid}/dao/${daoUuid}` + (fileId !== undefined ? `?file=${fileId}` : "");
}

interface DaoViewerProps {
  apuUuid: string;
  dao: DigitalObjectInfo;
  /** The deep-linked file to open first, when the host's URL names one. */
  initialFileId?: string | null;
  /** Page turns report the current file, so a routed host can keep its URL truthful. */
  onPageChange?: (fileId: string | undefined) => void;
  /** Embedded hosts link into the viewer's own (routed) page; that page itself does not. */
  showOwnPageLink?: boolean;
  /**
   * Page-turn keys work document-wide - for the viewer page, whose whole
   * surface is the viewer. Embedded viewers keep them scoped to themselves, so
   * arrows still scroll the description or walk the tree beside them.
   */
  globalKeyboard?: boolean;
  /**
   * The record's name over the scan, for a host that shows nothing else - a
   * phone's full-screen view: what the reader is looking at, and its heading.
   */
  title?: string;
}

/**
 * The digital-object viewer itself - toolbar, thumbnail rail, deep-zoom canvas,
 * keyboard model and the polite live region - independent of where it is
 * hosted: embedded as the record page's centerpiece (the old portal's
 * principle: a digitized record shows its scan immediately), or filling the
 * routed viewer page. It fills its host's height; the host owns the frame.
 * Either way it can also become the browser's fullscreen element, where the
 * browser offers that - the one way a phone gives the scan the whole screen.
 */
export default function DaoViewer({
  apuUuid,
  dao,
  initialFileId = null,
  onPageChange,
  showOwnPageLink = false,
  title,
  globalKeyboard = false,
}: DaoViewerProps) {
  const styles = useStyles();
  const { t } = useTranslation();
  const viewportRef = useRef<OsdViewportHandle>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const browserFullscreen = useFullscreen(rootRef);
  const hintId = useId();

  const pages = buildPages(dao.files);
  const hasPages = pages.length > 0;
  // a single page has no other page to pick; on a phone a second column would
  // squeeze the image into a stamp, and the toolbar turns the pages
  const narrow = useMediaQuery(`(max-width: ${STACK_MAX_WIDTH}px)`);
  const railShown = pages.length > 1 && !narrow;
  const titled = title !== undefined;
  const coveredMargins = useCoveredMargins(
    rootRef,
    toolbarRef,
    railRef,
    titleRef,
    hasPages,
    railShown,
    titled,
  );
  const [currentIndex, setCurrentIndex] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const [openFailed, setOpenFailed] = useState(false);
  const [navigatorShown, setNavigatorShown] = useState(false);
  const [viewportLocked, setViewportLocked] = useState(false);
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(NEUTRAL_ADJUSTMENTS);

  // the deep link decides the starting page once the data is there
  const resolvedIndex = currentIndex ?? (pages.length > 0 ? initialPageIndex(pages, initialFileId) : 0);

  const goTo = (index: number) => {
    const page = pages[index];
    if (page === undefined) {
      return;
    }
    setCurrentIndex(index);
    setOpenFailed(false);
    setStatus(t("dao.pageStatus", { page: index + 1, total: pages.length }));
    onPageChange?.(pageFileId(page));
  };

  // page-turn keys work wherever focus is within the viewer, except inside the
  // canvas (OpenSeadragon's own arrows pan there) and the page-number input
  const onKeyDown = (event: { key: string; target: EventTarget | null; preventDefault: () => void }) => {
    const target = event.target as HTMLElement;
    if (target.closest('[role="application"], input') !== null) {
      return;
    }
    const step =
      event.key === "ArrowRight" ? 1
      : event.key === "ArrowLeft" ? -1
      : event.key === "PageDown" ? 10
      : event.key === "PageUp" ? -10
      : null;
    if (step !== null) {
      event.preventDefault();
      goTo(Math.min(Math.max(resolvedIndex + step, 0), pages.length - 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      goTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      goTo(pages.length - 1);
    }
  };

  // the fullscreen page's whole surface is the viewer, so its keys are too
  const keyHandlerRef = useRef(onKeyDown);
  useEffect(() => {
    keyHandlerRef.current = onKeyDown;
  });
  useEffect(() => {
    if (!globalKeyboard) {
      return;
    }
    const listener = (event: KeyboardEvent) => keyHandlerRef.current(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [globalKeyboard]);

  if (pages.length === 0) {
    return <Text>{t("dao.notFound")}</Text>;
  }

  const page = pages[Math.min(resolvedIndex, pages.length - 1)];
  const currentFileId = pageFileId(page);

  const copyLink = async () => {
    try {
      // the viewer page's URL names the page exactly, wherever the viewer is hosted
      const url = window.location.origin + serverContextPath + viewerUrl(apuUuid, dao.uuid, currentFileId);
      await navigator.clipboard.writeText(url);
      setStatus(t("dao.linkCopied"));
    } catch {
      setStatus(t("dao.linkCopyFailed"));
    }
  };

  const source = openFailed ? null : pageSource(page);
  // a small picture is enough for a blur: the thumbnail, else a plain image itself
  const backdropUrl =
    page.thumbnail?.url ?? (page.kind === "image" ? page.published?.url : undefined);
  const hasBackdrop = source !== null && backdropUrl !== undefined;
  const pageLabel = t("dao.canvasLabel", {
    name: page.published?.name ?? t("dao.pageNumber", { page: page.index + 1 }),
  });
  const downloadUrl =
    page.published?.url !== undefined
      ? page.published.url + (page.published.url.includes("?") ? "&" : "?") + "download=true"
      : undefined;

  return (
    // a sideways drag pans the scan: it is not the frame's swipe;
    // the handler only reacts to page-turn keys bubbling from the controls below
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div ref={rootRef} className={styles.root} onKeyDown={onKeyDown} {...{ [NO_SWIPE_ATTRIBUTE]: "" }}>
      {title !== undefined && (
        <div ref={titleRef} className={styles.titleLayer}>
          <h1 className={mergeClasses(styles.bubble, styles.title)}>{title}</h1>
        </div>
      )}
      <div ref={toolbarRef} className={styles.toolbarLayer}>
        <ViewerToolbar
          pageCount={pages.length}
          currentIndex={page.index}
          onGoTo={goTo}
          onZoomIn={() => viewportRef.current?.zoomIn()}
          onZoomOut={() => viewportRef.current?.zoomOut()}
          onZoomFit={() => viewportRef.current?.home()}
          onRotateLeft={() => viewportRef.current?.rotateBy(-90)}
          onRotateRight={() => viewportRef.current?.rotateBy(90)}
          downloadUrl={downloadUrl}
          downloadName={page.published?.name}
          onCopyLink={() => void copyLink()}
          ownPageUrl={showOwnPageLink ? viewerUrl(apuUuid, dao.uuid, currentFileId) : undefined}
          fullscreen={browserFullscreen.enabled ? browserFullscreen.active : undefined}
          onToggleFullscreen={browserFullscreen.toggle}
          navigatorShown={navigatorShown}
          onToggleNavigator={() => setNavigatorShown(!navigatorShown)}
          viewportLocked={viewportLocked}
          onToggleViewportLock={() => setViewportLocked(!viewportLocked)}
          adjustments={adjustments}
          onAdjust={setAdjustments}
          pagingElsewhere={railShown}
          className={styles.bubble}
        />
      </div>
      <div className={styles.content}>
        {railShown && (
          <div ref={railRef} className={styles.railLayer}>
            <div className={mergeClasses(styles.bubble, styles.railBubble)}>
              <PageControls pageCount={pages.length} currentIndex={page.index} onGoTo={goTo} />
              <ThumbnailRail pages={pages} currentIndex={page.index} onSelect={goTo} />
            </div>
          </div>
        )}
        <div className={styles.stage}>
          {dao.footer !== undefined && (
            <div className={`${styles.overlay} ${styles.footerOverlay}`}>
              {dao.footer.licenseImage !== undefined && (
                // decoration: the license statement beside it is the content
                <img src={dao.footer.licenseImage} alt="" className={styles.footerImage} />
              )}
              <span>
                {dao.footer.dedication !== undefined && (
                  <Runs runs={dao.footer.dedication} linkClassName={styles.footerLink} />
                )}
                {dao.footer.dedication !== undefined && dao.footer.license !== undefined && (
                  <span aria-hidden="true" className={styles.footerSeparator}>
                    |
                  </span>
                )}
                {dao.footer.license !== undefined && (
                  <Runs runs={dao.footer.license} linkClassName={styles.footerLink} />
                )}
              </span>
            </div>
          )}
          {source === null && (
            <div className={styles.downloadCard}>
              <Text>{openFailed ? t("dao.loadError") : t("dao.noPreview")}</Text>
              {downloadUrl !== undefined && (
                <a href={downloadUrl} download={page.published?.name} className={styles.link}>
                  {t("dao.downloadNamed", {
                    name: page.published?.name ?? t("dao.pageNumber", { page: page.index + 1 }),
                  })}
                </a>
              )}
            </div>
          )}
        </div>
      </div>
      {hasBackdrop && <PageBackdrop url={backdropUrl} />}
      {source !== null && (
        <div
          className={styles.canvas}
          // the reader's brightness/contrast, a plain CSS filter over the canvas
          style={
            adjustments === NEUTRAL_ADJUSTMENTS
              ? undefined
              : { filter: `brightness(${adjustments.brightness}%) contrast(${adjustments.contrast}%)` }
          }
        >
          <OsdViewport
            ref={viewportRef}
            source={source}
            label={pageLabel}
            describedBy={hintId}
            navigatorVisible={navigatorShown}
            preserveViewport={viewportLocked}
            margins={coveredMargins}
            onOpenFailed={() => {
              setOpenFailed(true);
              setStatus(t("dao.loadError"));
            }}
          />
        </div>
      )}
      <p id={hintId} className={styles.srOnly}>
        {t("dao.keyboardHint")}
      </p>
      <div role="status" aria-live="polite" className={styles.srOnly}>
        {status}
      </div>
    </div>
  );
}
