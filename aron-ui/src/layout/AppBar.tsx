import { makeStyles, tokens } from "@fluentui/react-components";
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";
import BasketButton from "../orders/BasketButton";
import AppMenu from "./AppMenu";
import { APP_ACTIONS_HEIGHT, APP_BAR_HEIGHT } from "./appBarItem";
import { PRIMARY_DARK, PRIMARY_MAIN } from "./palette";

/** Where a page's own items go in the bar: absent where there is no bar. */
export const AppBarSlotContext = createContext<HTMLElement | null>(null);

/** Where a page's actions go, in a bar of their own above the phone's bar. */
export const AppBarActionsSlotContext = createContext<HTMLElement | null>(null);

const WHITE = "#ffffff";
const DIVIDER = "rgba(255, 255, 255, 0.35)";

const useStyles = makeStyles({
  // the page's actions, in the page's colours: they are the page's, not the
  // frame's. Under the dimmed page of a drawer (ApuPage), not over it.
  actions: {
    position: "fixed",
    left: 0,
    right: 0,
    bottom: `${APP_BAR_HEIGHT}px`,
    zIndex: 8,
    display: "flex",
    height: `${APP_ACTIONS_HEIGHT}px`,
    boxSizing: "border-box",
    backgroundColor: tokens.colorNeutralBackground1,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    // no bar where the page has no actions
    ":empty": {
      display: "none",
    },
  },
  // the header's colours, as the header's counterpart at the bottom. Fluent's
  // tokens are re-pointed for the bar's own items - buttons, tabs, the
  // basket's count - so each of their states inverts with them; the menu and
  // the dialogs open outside the bar and keep the page's colours.
  bar: {
    position: "fixed",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    display: "flex",
    height: `${APP_BAR_HEIGHT}px`,
    boxSizing: "border-box",
    backgroundColor: PRIMARY_DARK,
    color: WHITE,
    "--colorNeutralForeground1": WHITE,
    // a selected tab's name while hovered - which a tap leaves it on a phone
    "--colorNeutralForeground1Hover": WHITE,
    "--colorNeutralForeground1Pressed": WHITE,
    "--colorNeutralForeground2": WHITE,
    "--colorNeutralForeground2Hover": WHITE,
    "--colorNeutralForeground2Pressed": WHITE,
    "--colorNeutralForeground2BrandHover": WHITE,
    "--colorNeutralForeground2BrandPressed": WHITE,
    "--colorNeutralForeground2BrandSelected": WHITE,
    "--colorCompoundBrandForeground1": WHITE,
    "--colorCompoundBrandForeground1Hover": WHITE,
    "--colorCompoundBrandForeground1Pressed": WHITE,
    "--colorCompoundBrandStroke": WHITE,
    "--colorCompoundBrandStrokeHover": WHITE,
    "--colorCompoundBrandStrokePressed": WHITE,
    "--colorTransparentBackgroundHover": PRIMARY_MAIN,
    "--colorTransparentBackgroundPressed": PRIMARY_MAIN,
    "--colorSubtleBackgroundHover": PRIMARY_MAIN,
    "--colorSubtleBackgroundPressed": PRIMARY_MAIN,
    // the focus ring must stay visible against the dark bar
    "--colorStrokeFocus2": WHITE,
    // the basket's count: light on the dark bar
    "--colorBrandBackground": WHITE,
    "--colorNeutralForegroundOnBrand": PRIMARY_DARK,
  },
  // the page's items are the bar's own, no box around them
  pageItems: {
    display: "contents",
    // no divider where the page has nothing in the bar
    "&:empty + div::before": {
      display: "none",
    },
  },
  end: {
    display: "flex",
    flexShrink: 0,
    marginLeft: "auto",
    // a divider sets the basket and the menu, the same on every page, apart
    // from the page's own items
    "::before": {
      content: '""',
      alignSelf: "center",
      flexShrink: 0,
      width: tokens.strokeWidthThin,
      height: "24px",
      backgroundColor: DIVIDER,
    },
    "&:empty::before": {
      display: "none",
    },
  },
});

/**
 * The phone's bar, fixed at the window's bottom on every page, within the
 * thumb's reach: the page's own items from the left - a record's tree and
 * views - and at the right end, past a divider, the order basket, once it
 * holds something, and the menu with the sections and the language, which the
 * header gives up on a phone. Every item the same size. Above it, where a
 * page has some, the page's actions in a bar of their own. The frame keeps
 * room for both (AppLayout).
 */
export default function AppBar({
  slotRef,
  actionsSlotRef,
  actionsInert,
  menuOpen,
  onMenuOpenChange,
}: {
  slotRef: (slot: HTMLElement | null) => void;
  actionsSlotRef: (slot: HTMLElement | null) => void;
  /** The actions out of reach with the page they belong to (AppChrome.inert). */
  actionsInert: boolean;
  /** The menu's sidebar is open: the frame keeps the page out of reach meanwhile. */
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const styles = useStyles();
  const inertProps = actionsInert ? { inert: "" as const } : {};
  // under the menu the page's own items would open a second sidebar
  const menuInertProps = menuOpen ? { inert: "" as const } : {};
  return (
    <>
      <div ref={actionsSlotRef} className={styles.actions} {...inertProps} />
      <div className={styles.bar}>
        <div ref={slotRef} className={styles.pageItems} {...menuInertProps} />
        <div className={styles.end}>
          <BasketButton inBar />
          <AppMenu open={menuOpen} onOpenChange={onMenuOpenChange} />
        </div>
      </div>
    </>
  );
}

/** A page's actions in a bar above the phone's bar; nothing where there is no bar. */
export function AppBarActions({ children }: { children: ReactNode }) {
  const slot = useContext(AppBarActionsSlotContext);
  return slot ? createPortal(children, slot) : null;
}

/** A page's own items in the phone's bar; nothing where there is no bar. */
export function AppBarItems({ children }: { children: ReactNode }) {
  const slot = useContext(AppBarSlotContext);
  return slot ? createPortal(children, slot) : null;
}
