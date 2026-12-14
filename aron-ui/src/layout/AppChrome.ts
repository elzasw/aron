import { createContext, useContext, useLayoutEffect } from "react";

/** How much of the application's frame a page wants around it. */
export interface AppChrome {
  /** The header and the breadcrumb strip. */
  top: boolean;
  footer: boolean;
  /** Pixels kept free at the window's bottom for a bar the page fixes there. */
  bottomInset: number;
}

export const FULL_CHROME: AppChrome = { top: true, footer: true, bottomInset: 0 };

/** The frame's setter, provided by AppLayout. */
export const AppChromeContext = createContext<(chrome: AppChrome) => void>(() => {});

/**
 * Asks the frame for less of itself while the calling page shows - a phone's
 * full-screen view, a bar of the page's own at the bottom - and gives all of
 * it back when the page goes. Applied before the browser paints, so the frame
 * never shows in its old shape and a page can scroll within the new one.
 */
export function useAppChrome({ top, footer, bottomInset }: AppChrome): void {
  const setChrome = useContext(AppChromeContext);
  useLayoutEffect(() => {
    setChrome({ top, footer, bottomInset });
  }, [setChrome, top, footer, bottomInset]);
  useLayoutEffect(() => () => setChrome(FULL_CHROME), [setChrome]);
}
