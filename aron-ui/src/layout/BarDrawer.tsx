import {
  createPresenceComponent,
  makeStyles,
  mergeClasses,
  motionTokens,
  OverlayDrawer,
  tokens,
} from "@fluentui/react-components";
import { type ReactNode, useEffect } from "react";
import { APP_BAR_HEIGHT } from "./appBarItem";

/** The page dimming under the sidebar, at the sidebar's pace. */
const ScrimFade = createPresenceComponent({
  enter: { keyframes: [{ opacity: 0 }, { opacity: 1 }], duration: motionTokens.durationGentle },
  exit: { keyframes: [{ opacity: 1 }, { opacity: 0 }], duration: motionTokens.durationGentle },
});

const useStyles = makeStyles({
  // the content fills the sidebar, scrolling inside it, and the sidebar the
  // screen above the bar but a narrow margin, a bubble over the page: a phone
  // has no width to spare beside it
  drawer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    // Fluent's own width variable, which its slide-in motion also reads
    "--fui-Drawer--size": `calc(100vw - 2 * ${tokens.spacingHorizontalS})`,
    top: tokens.spacingHorizontalS,
    bottom: `calc(${APP_BAR_HEIGHT}px + ${tokens.spacingHorizontalS})`,
    borderRadius: tokens.borderRadiusXLarge,
    zIndex: 10,
  },
  // clear of the screen's edge it slides in from
  atStart: {
    left: tokens.spacingHorizontalS,
  },
  atEnd: {
    right: tokens.spacingHorizontalS,
  },
  // the page dimmed under the sidebar, the bar left clear; a tap on it closes
  // the sidebar
  scrim: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: `${APP_BAR_HEIGHT}px`,
    zIndex: 9,
    backgroundColor: tokens.colorBackgroundOverlay,
    // a finger dragging on it would scroll the page underneath
    touchAction: "none",
  },
});

/**
 * A phone's sidebar, opened from a button of the page's in the phone's bar
 * (AppBar): a bubble over the page, ending above the bar. Not modal, so the
 * bar stays in reach and the button that opened it can close it; the page
 * beside it is dimmed instead, and the caller keeps it out of reach while the
 * sidebar is open (`inert`, AppChrome.inert). Escape and a tap on the dimmed
 * page close it too.
 */
export default function BarDrawer({
  label,
  open,
  onClose,
  position = "start",
  className,
  children,
}: {
  /** The sidebar's own look, where it is not the page's. */
  className?: string;
  /** The side it slides in from: the side of the bar its button is at. */
  position?: "start" | "end";
  /** The sidebar's accessible name. */
  label: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  // the page under the sidebar stays where it is: a scroll that reaches the
  // end of the sidebar's content would otherwise carry on into the page
  useEffect(() => {
    if (!open) {
      return;
    }
    const page = document.documentElement;
    const previousOverflow = page.style.overflow;
    page.style.overflow = "hidden";
    return () => {
      page.style.overflow = previousOverflow;
    };
  }, [open]);
  return (
    <>
      <ScrimFade visible={open} unmountOnExit>
        <div aria-hidden="true" className={styles.scrim} onClick={onClose} />
      </ScrimFade>
      <OverlayDrawer
        aria-label={label}
        modalType="non-modal"
        size="full"
        // Fluent paces a drawer by its size, a full-screen one at half a
        // second; this one moves at a small drawer's pace
        surfaceMotion={{ children: (Motion, motion) => <Motion {...motion} size="small" /> }}
        className={mergeClasses(
          styles.drawer,
          position === "end" ? styles.atEnd : styles.atStart,
          className,
        )}
        position={position}
        open={open}
        onOpenChange={(_, drawer) => {
          if (!drawer.open) {
            onClose();
          }
        }}
      >
        {children}
      </OverlayDrawer>
    </>
  );
}
