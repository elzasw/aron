import { makeStyles, mergeClasses, Text, tokens } from "@fluentui/react-components";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigationType } from "react-router-dom";
import { systemApi } from "../api/client";
import { useUiConfig } from "../api/useUiConfig";
import ApiErrorBar from "../errors/ApiErrorBar";
import AppBar, { AppBarActionsSlotContext, AppBarSlotContext } from "./AppBar";
import { type PageSidebar, PageSidebarContext, useSwipe } from "./swipe";
import { APP_ACTIONS_HEIGHT, APP_BAR_HEIGHT } from "./appBarItem";
import { AppChromeContext, FULL_CHROME, type AppChrome } from "./AppChrome";
import AppHeader from "./AppHeader";
import { STACKED } from "./breakpoints";
import Breadcrumbs from "./Breadcrumbs";
import FooterColumns from "./FooterColumns";
import { PRIMARY_DARK } from "./palette";
import useMediaQuery from "./useMediaQuery";

/** Target of the skip link; also the element focused after a route change. */
const MAIN_ID = "main-content";

const useStyles = makeStyles({
  // The frame is one viewport tall, which is what gives the routed content a
  // height to divide: a page whose panes scroll internally (the record detail)
  // then fits exactly and the document does not scroll at all. A page that
  // cannot shrink still grows past the frame and the document scrolls as
  // before, footer and all - the frame decides nothing for such a page.
  root: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
    boxSizing: "border-box",
    backgroundColor: tokens.colorNeutralBackground1,
  },
  // The phone's bar (AppBar) is kept free at the frame's end. An element of
  // its own and not the frame's padding: a page longer than the frame grows
  // past it, padding and all, and its footer would end under the bar.
  barRoom: {
    flexShrink: 0,
    height: `${APP_BAR_HEIGHT}px`,
  },
  // and the page's bar of actions above it
  barRoomWithActions: {
    height: `${APP_BAR_HEIGHT + APP_ACTIONS_HEIGHT}px`,
  },
  // off-screen until focused: the first Tab of the page reveals it
  skipLink: {
    position: "absolute",
    left: "-9999px",
    top: "0",
    zIndex: 100,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    borderRadius: tokens.borderRadiusMedium,
    ":focus": {
      left: tokens.spacingHorizontalM,
      top: tokens.spacingVerticalM,
      outline: `2px solid ${tokens.colorStrokeFocus2}`,
    },
  },
  // carries inert for a component it wraps, without a box of its own
  inertWrapper: {
    display: "contents",
  },
  main: {
    flexGrow: 1,
    display: "flex",
    flexDirection: "column",
    // the anchor a page can fill exactly (see ApuPage): a page positioned
    // against this contributes no height of its own, so the region keeps the
    // frame's leftover. A page in normal flow is unaffected and still grows.
    position: "relative",
    // focused programmatically after a route change - no ring for a region
    ":focus": {
      outline: "none",
    },
  },
  // One footer, in the header's colour, so the page is bookended and the
  // deployment's own columns and the links it must publish read as one thing
  // rather than as two stacked bands.
  footer: {
    display: "flex",
    flexDirection: "column",
    backgroundColor: PRIMARY_DARK,
    color: "#ffffff",
  },
  // the deployment's columns, where it configures them (home page only)
  columns: {
    padding: `${tokens.spacingVerticalXXL} ${tokens.spacingHorizontalXXL}`,
    "@media (max-width: 860px)": {
      padding: `${tokens.spacingVerticalXL} ${tokens.spacingHorizontalM}`,
    },
  },
  // the row every page carries. A divider rather than a border between blocks:
  // it separates two parts of one footer, so it is drawn in the footer's own ink.
  utilities: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}`,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXXL}`,
    fontSize: tokens.fontSizeBase200,
    "@media (max-width: 860px)": {
      padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    },
  },
  withColumns: {
    borderTop: "1px solid rgba(255, 255, 255, 0.2)",
  },
  footerLinks: {
    display: "flex",
    flexWrap: "wrap",
    gap: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalL}`,
  },
  footerLink: {
    color: "inherit",
    fontSize: tokens.fontSizeBase200,
  },
  version: {
    marginLeft: "auto",
    color: "inherit",
  },
});

/**
 * Application frame: configuration-driven header, breadcrumb strip, routed
 * content, and one footer - the page's single `contentinfo`. It carries the
 * links a deployment must publish everywhere, the running version where the
 * deployment discloses it, and on the home page the deployment's own columns
 * above them, so a reader sees one footer rather than two stacked bands.
 *
 * Accessibility (doc/accessibility.md): the skip link lets a keyboard user pass
 * the repeated header, and a route change parks focus on the main region so a
 * screen reader reads the new page instead of staying in the old context.
 */
export default function AppLayout() {
  const styles = useStyles();
  const { t } = useTranslation();
  const location = useLocation();
  const navigationType = useNavigationType();
  const mainRef = useRef<HTMLElement>(null);
  const shownPath = useRef<string | null>(null);
  const [chrome, setChrome] = useState<AppChrome>(FULL_CHROME);
  const stacked = useMediaQuery(STACKED);
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const { data: info } = useQuery({
    queryKey: ["system-info"],
    queryFn: () => systemApi.systemGetInfo(),
  });
  const { data: config } = useUiConfig();

  useEffect(() => {
    // only a new page counts: the search page navigates to itself whenever a
    // filter changes, and taking the focus back would drop the reader out of
    // the control they just used
    if (shownPath.current === location.pathname) {
      return;
    }
    const firstPage = shownPath.current === null;
    shownPath.current = location.pathname;
    if (firstPage) {
      return;
    }
    // a new page starts at its top; going back leaves the position alone, so
    // the browser can restore where the reader was
    if (navigationType !== "POP") {
      window.scrollTo({ top: 0 });
    }
    // the scroll above is the only one: focusing without preventScroll would
    // make the browser pull the main region's top to the viewport top and take
    // the header with it
    mainRef.current?.focus({ preventScroll: true });
  }, [location.pathname, navigationType]);

  const focusMain = () => mainRef.current?.focus();
  const footerLinks = config?.footerLinks ?? [];
  // the deployment's footer columns, on the page they are configured for; see
  // FooterColumns for why they are not on every page
  const columns = location.pathname === "/" ? config?.homePage?.footer : undefined;
  // the phone's menu is a sidebar over the page, which it keeps out of reach
  // as a page's own sidebar does; no bar, no menu
  const menuShown = stacked && menuOpen;
  // A phone's sidebars follow the finger's direction: the menu comes from the
  // right on a swipe to the left, the page's own sidebar from the left on a
  // swipe to the right, and each goes back the way it came.
  const pageSidebar = useRef<PageSidebar | null>(null);
  const setPageSidebar = useCallback((sidebar: PageSidebar | null) => {
    pageSidebar.current = sidebar;
  }, []);
  // one sidebar at a time: the menu takes the place of the page's own
  const onMenuOpenChange = useCallback((open: boolean) => {
    const sidebar = pageSidebar.current;
    if (open && sidebar?.open === true) {
      sidebar.setOpen(false);
    }
    setMenuOpen(open);
  }, []);
  useSwipe(stacked, (direction) => {
    const sidebar = pageSidebar.current;
    const sidebarOpen = sidebar?.open === true;
    if (direction === "left") {
      if (sidebarOpen) {
        sidebar.setOpen(false);
      } else if (!menuOpen) {
        setMenuOpen(true);
      }
      return;
    }
    if (menuOpen) {
      setMenuOpen(false);
    } else if (sidebar !== null && !sidebarOpen) {
      sidebar.setOpen(true);
    }
  });
  const frameInert = chrome.inert === true || menuShown;
  const inertProps = frameInert ? { inert: "" as const } : {};
  const actionsRowShown = stacked && chrome.actionsRow === true;

  const footer = (
    <footer className={styles.footer} {...inertProps}>
      {columns && (
        <div className={styles.columns}>
          <FooterColumns footer={columns} />
        </div>
      )}
      <div className={mergeClasses(styles.utilities, columns && styles.withColumns)}>
        {footerLinks.length > 0 && (
          <nav aria-label={t("app.footer.label")} className={styles.footerLinks}>
            {footerLinks.map((link) => (
              <a key={link.url} className={styles.footerLink} href={link.url}>
                {/* a well-known link is labelled by the UI in the reader's
                    language; a free link brings its own label */}
                {link.label ?? (link.code ? t(`app.footer.link.${link.code}`) : link.url)}
              </a>
            ))}
          </nav>
        )}
        {/* the running version only where the deployment discloses it
            (system.expose-version); withheld, the server sends none */}
        {info?.version && (
          <Text size={200} className={styles.version}>
            {t("app.footer.version", { name: info.name, version: info.version })}
          </Text>
        )}
      </div>
    </footer>
  );

  // a page may ask for less of the frame (AppChrome): a phone's full-screen
  // view drops the header and the footer. A phone has the bar at the bottom,
  // a page's own items in it and its actions in a bar above it (AppBar).
  return (
    <AppChromeContext.Provider value={setChrome}>
      <PageSidebarContext.Provider value={setPageSidebar}>
      <AppBarSlotContext.Provider value={barSlot}>
        <AppBarActionsSlotContext.Provider value={actionsSlot}>
          <div className={styles.root}>
            {/* the fragment href documents the target; focus is moved by hand
                because the SPA shell carries a <base href>, against which a
                bare #fragment would resolve to the portal root instead of the
                current page */}
            <a
              className={styles.skipLink}
              href={`#${MAIN_ID}`}
              onClick={(event) => {
                event.preventDefault();
                focusMain();
              }}
              {...inertProps}
            >
              {t("nav.skipToContent")}
            </a>
            {/* the frame made inert while a page asks (AppChrome) - all of it
                but the errors, which must still be announced, and the phone's
                bar */}
            {chrome.top && (
              <div className={styles.inertWrapper} {...inertProps}>
                <AppHeader />
              </div>
            )}
            <ApiErrorBar />
            {chrome.top && (
              <div className={styles.inertWrapper} {...inertProps}>
                <Breadcrumbs />
              </div>
            )}
            {/* a page keeps its own content out of reach under its own
                sidebar; under the menu's the frame does it for the page */}
            <main
              id={MAIN_ID}
              ref={mainRef}
              tabIndex={-1}
              className={styles.main}
              {...(menuShown ? { inert: "" as const } : {})}
            >
              <Outlet />
            </main>
            {chrome.footer && footer}
            {stacked && (
              <div
                aria-hidden="true"
                className={mergeClasses(
                  styles.barRoom,
                  actionsRowShown && styles.barRoomWithActions,
                )}
              />
            )}
            {stacked && (
              <AppBar
                slotRef={setBarSlot}
                actionsSlotRef={setActionsSlot}
                actionsInert={frameInert}
                menuOpen={menuShown}
                onMenuOpenChange={onMenuOpenChange}
              />
            )}
          </div>
        </AppBarActionsSlotContext.Provider>
      </AppBarSlotContext.Provider>
      </PageSidebarContext.Provider>
    </AppChromeContext.Provider>
  );
}
