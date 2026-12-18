export function storedWidth(key: string, min: number, max: number, fallback: number): number {
  try {
    const stored = Number(window.localStorage.getItem(key));
    return stored >= min && stored <= max ? stored : fallback;
  } catch {
    // storage can be unavailable (private mode, blocked cookies) - not fatal
    return fallback;
  }
}

export function rememberWidth(key: string, width: number): void {
  try {
    window.localStorage.setItem(key, String(width));
  } catch {
    // a reader without storage simply starts from the default width again
  }
}

export function storedCollapsed(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

export function rememberCollapsed(key: string, collapsed: boolean): void {
  try {
    window.localStorage.setItem(key, String(collapsed));
  } catch {
    // a reader without storage simply starts expanded again
  }
}
