import { createContext, useContext, useLayoutEffect } from "react";

/** How much of the application's frame a page wants around it. */
export interface AppChrome {
  /** The header and the breadcrumb strip. */
  top: boolean;
  footer: boolean;
  /**
   * The frame out of reach - of focus, the pointer and assistive technology -
   * while the page holds the reader in something of its own that leaves a
   * part of the page usable, so a modal dialog will not do.
   */
  inert?: boolean;
  /** Room kept above the phone's bar for the page's bar of actions (AppBarActions). */
  actionsRow?: boolean;
}

export const FULL_CHROME: AppChrome = { top: true, footer: true, inert: false };

/** The frame's setter, provided by AppLayout. */
export const AppChromeContext = createContext<(chrome: AppChrome) => void>(() => {});

/**
 * Asks the frame for less of itself while the calling page shows - a phone's
 * full-screen view - and gives all of it back when the page goes. Applied
 * before the browser paints, so the frame never shows in its old shape and a
 * page can scroll within the new one.
 */
export function useAppChrome({
  top,
  footer,
  inert = false,
  actionsRow = false,
}: AppChrome): void {
  const setChrome = useContext(AppChromeContext);
  useLayoutEffect(() => {
    setChrome({ top, footer, inert, actionsRow });
  }, [setChrome, top, footer, inert, actionsRow]);
  useLayoutEffect(() => () => setChrome(FULL_CHROME), [setChrome]);
}
