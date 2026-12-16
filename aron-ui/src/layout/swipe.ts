import { createContext, useContext, useEffect, useRef } from "react";

/** A page's own sidebar in the phone's frame - a record's tree, the search's filters. */
export interface PageSidebar {
  open: boolean;
  setOpen: (open: boolean) => void;
}

/** How a page tells the frame of its sidebar, so a swipe can open and close it. */
export const PageSidebarContext = createContext<(sidebar: PageSidebar | null) => void>(() => {});

/**
 * Makes the page's sidebar the one a swipe to the right opens (AppLayout);
 * nothing while the page has none.
 */
export function usePageSidebar(available: boolean, open: boolean, setOpen: (open: boolean) => void) {
  const register = useContext(PageSidebarContext);
  useEffect(() => {
    register(available ? { open, setOpen } : null);
    return () => register(null);
  }, [register, available, open, setOpen]);
}

/** Marks an element inside which a swipe is the element's own: a scan is panned by it. */
export const NO_SWIPE_ATTRIBUTE = "data-no-swipe";

/** A finger has to travel this far, in CSS pixels, to count as a swipe. */
const SWIPE_DISTANCE = 64;
/** ...and in at most this long; a slower drag is something else - a selection, a scroll. */
const SWIPE_TIME_MS = 600;
/** ...and this many times farther sideways than up or down. */
const SWIPE_STRAIGHTNESS = 2;

/** Controls and regions that use a sideways drag themselves. */
const MODAL_DIALOG = '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]';
const OWN_DRAG =
  `[${NO_SWIPE_ATTRIBUTE}], input, textarea, select, [role="slider"], [contenteditable="true"], ` +
  MODAL_DIALOG;

/** Whether a sideways drag from here belongs to what is under the finger. */
function hasOwnDrag(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return true;
  }
  if (target.closest(OWN_DRAG) !== null) {
    return true;
  }
  // anything that scrolls sideways under the finger
  for (let element: Element | null = target; element !== null; element = element.parentElement) {
    const scrollsSideways =
      element.scrollWidth > element.clientWidth &&
      ["auto", "scroll"].includes(getComputedStyle(element).overflowX);
    if (scrollsSideways) {
      return true;
    }
  }
  return false;
}

/**
 * Calls back on a one-finger swipe to the left or to the right anywhere in
 * the document, but where the drag belongs to what is under the finger. Only
 * observes: the touch is never taken from the page, so scrolling and the
 * browser's own gestures - a swipe from the screen's edge to go back - work
 * as they did.
 */
export function useSwipe(enabled: boolean, onSwipe: (direction: "left" | "right") => void) {
  const onSwipeRef = useRef(onSwipe);
  useEffect(() => {
    onSwipeRef.current = onSwipe;
  });
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let start: { x: number; y: number; time: number } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      const oneFinger = event.touches.length === 1;
      // a modal dialog holds the reader: its backdrop lies outside the dialog's
      // own element, and a swipe there must not open a sidebar behind it
      const modalIsOpen = document.querySelector(MODAL_DIALOG) !== null;
      start =
        oneFinger && !modalIsOpen && !hasOwnDrag(event.target)
          ? { x: event.touches[0].clientX, y: event.touches[0].clientY, time: event.timeStamp }
          : null;
    };
    const onTouchEnd = (event: TouchEvent) => {
      const from = start;
      start = null;
      if (from === null || event.changedTouches.length !== 1 || event.touches.length > 0) {
        return;
      }
      const deltaX = event.changedTouches[0].clientX - from.x;
      const deltaY = event.changedTouches[0].clientY - from.y;
      const isSwipe =
        Math.abs(deltaX) >= SWIPE_DISTANCE &&
        Math.abs(deltaX) >= SWIPE_STRAIGHTNESS * Math.abs(deltaY) &&
        event.timeStamp - from.time <= SWIPE_TIME_MS;
      if (isSwipe) {
        onSwipeRef.current(deltaX < 0 ? "left" : "right");
      }
    };
    const onTouchCancel = () => {
      start = null;
    };
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [enabled]);
}
