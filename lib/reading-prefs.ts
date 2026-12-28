// Pure server- and client-safe helpers for theme (System / Light / Dark), text size (S / M / L), and practice timer visibility.

export type ThemePref = 'system' | 'light' | 'dark';
export type TextSizePref = 's' | 'm' | 'l';
export type ShowTimerPref = 'on' | 'off';

export const THEME_COOKIE = 'recall_theme';
export const TEXT_SIZE_COOKIE = 'recall_text_size';
export const SHOW_TIMER_COOKIE = 'recall_show_timer';
export const THEME_STORAGE_KEY = 'recall.theme';
export const TEXT_SIZE_STORAGE_KEY = 'recall.textSize';
export const SHOW_TIMER_STORAGE_KEY = 'recall.showTimer';
export const READING_POPOVER_SELECTOR = '[data-reading-popover="true"]';
const READING_PREFS_CHANGE_EVENT = 'recall:reading-prefs-change';

/**
 * Returns true only when the event target or current document.activeElement
 * sits inside an open reading controls popover.
 */
export function isReadingPopoverFocused(target?: EventTarget | null): boolean {
  const targetEl = typeof Element !== 'undefined' && target instanceof Element ? target : null;
  if (targetEl?.closest(READING_POPOVER_SELECTOR)) return true;
  const activeEl =
    typeof document !== 'undefined' &&
    typeof Element !== 'undefined' &&
    document.activeElement instanceof Element
      ? document.activeElement
      : null;
  return Boolean(activeEl?.closest(READING_POPOVER_SELECTOR));
}

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isThemePref(value: unknown): value is ThemePref {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isTextSizePref(value: unknown): value is TextSizePref {
  return value === 's' || value === 'm' || value === 'l';
}

export function parseThemePref(value: unknown): ThemePref {
  return isThemePref(value) ? value : 'system';
}

export function parseTextSizePref(value: unknown): TextSizePref {
  return isTextSizePref(value) ? value : 'm';
}

export function isShowTimerPref(value: unknown): value is ShowTimerPref {
  return value === 'on' || value === 'off';
}

export function parseShowTimerPref(value: unknown): ShowTimerPref {
  if (value === true || value === 'on' || value === '1' || value === 'true') return 'on';
  if (value === false || value === 'off' || value === '0' || value === 'false') return 'off';
  return 'on';
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

function writeCookie(name: string, value: string): void {
  if (typeof document === 'undefined') return;
  const secure = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
}

function applyThemeToDocument(theme: ThemePref): void {
  if (typeof document === 'undefined') return;
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

function applyTextSizeToDocument(size: TextSizePref): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-text-size', size);
}

export function readThemePref(): ThemePref {
  if (typeof window === 'undefined') return 'system';
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemePref(stored)) return stored;
  } catch {
    // Storage can be blocked; fall through to cookie/DOM.
  }
  const cookieVal = readCookie(THEME_COOKIE);
  if (isThemePref(cookieVal)) return cookieVal;
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme');
    if (isThemePref(attr)) return attr;
  }
  return 'system';
}

export function readTextSizePref(): TextSizePref {
  if (typeof window === 'undefined') return 'm';
  try {
    const stored = window.localStorage.getItem(TEXT_SIZE_STORAGE_KEY);
    if (isTextSizePref(stored)) return stored;
  } catch {
    // Storage can be blocked; fall through to cookie/DOM.
  }
  const cookieVal = readCookie(TEXT_SIZE_COOKIE);
  if (isTextSizePref(cookieVal)) return cookieVal;
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-text-size');
    if (isTextSizePref(attr)) return attr;
  }
  return 'm';
}

export function readShowTimerPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const stored = window.localStorage.getItem(SHOW_TIMER_STORAGE_KEY);
    if (isShowTimerPref(stored)) return stored === 'on';
  } catch {
    // Storage can be blocked; fall through to cookie.
  }
  const cookieVal = readCookie(SHOW_TIMER_COOKIE);
  if (isShowTimerPref(cookieVal)) return cookieVal === 'on';
  return true;
}

export function writeThemePref(theme: ThemePref): void {
  applyThemeToDocument(theme);
  writeCookie(THEME_COOKIE, theme);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Storage can be blocked; DOM attribute and cookie still apply.
    }
    window.dispatchEvent(new Event(READING_PREFS_CHANGE_EVENT));
  }
}

export function writeTextSizePref(size: TextSizePref): void {
  applyTextSizeToDocument(size);
  writeCookie(TEXT_SIZE_COOKIE, size);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TEXT_SIZE_STORAGE_KEY, size);
    } catch {
      // Storage can be blocked; DOM attribute and cookie still apply.
    }
    window.dispatchEvent(new Event(READING_PREFS_CHANGE_EVENT));
  }
}

export function writeShowTimerPref(show: boolean): void {
  const value: ShowTimerPref = show ? 'on' : 'off';
  writeCookie(SHOW_TIMER_COOKIE, value);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SHOW_TIMER_STORAGE_KEY, value);
    } catch {
      // Storage can be blocked; cookie still applies.
    }
    window.dispatchEvent(new Event(READING_PREFS_CHANGE_EVENT));
  }
}

/** Syncs DOM attributes and cookies from persisted localStorage/cookie preferences without dispatching extra events. */
export function syncReadingPrefsToDocument(): void {
  const theme = readThemePref();
  const size = readTextSizePref();
  const showTimer: ShowTimerPref = readShowTimerPref() ? 'on' : 'off';
  applyThemeToDocument(theme);
  applyTextSizeToDocument(size);
  if (readCookie(THEME_COOKIE) !== theme) writeCookie(THEME_COOKIE, theme);
  if (readCookie(TEXT_SIZE_COOKIE) !== size) writeCookie(TEXT_SIZE_COOKIE, size);
  if (readCookie(SHOW_TIMER_COOKIE) !== showTimer) writeCookie(SHOW_TIMER_COOKIE, showTimer);
}

export function subscribeReadingPrefs(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === THEME_STORAGE_KEY ||
      event.key === TEXT_SIZE_STORAGE_KEY ||
      event.key === SHOW_TIMER_STORAGE_KEY
    ) {
      applyThemeToDocument(readThemePref());
      applyTextSizeToDocument(readTextSizePref());
      listener();
    }
  };
  const onCustom = () => {
    listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(READING_PREFS_CHANGE_EVENT, onCustom);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(READING_PREFS_CHANGE_EVENT, onCustom);
  };
}
