"use client";

import { useCallback, useSyncExternalStore } from "react";

export const SHORTCUTS_STORAGE_KEY = "recall.shortcuts.v1";
export const SHORTCUTS_CHANGE_EVENT = "recall:shortcuts-change";

// Fallback used only when localStorage throws (e.g. private browsing or restricted storage).
let shortcutsMemoryFallback: boolean | null = null;

/**
 * Reads the persisted keyboard shortcuts preference from localStorage.
 * Defaults to `true` when unset, invalid, on the server, or if storage is blocked.
 */
export function readShortcutsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (raw === null) return true;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "boolean") return parsed;
    return true;
  } catch {
    return shortcutsMemoryFallback ?? true;
  }
}

/**
 * Persists the keyboard shortcuts preference to localStorage and notifies
 * listeners in the current tab.
 */
export function writeShortcutsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(enabled));
    shortcutsMemoryFallback = null;
  } catch {
    shortcutsMemoryFallback = enabled;
  }
  window.dispatchEvent(new Event(SHORTCUTS_CHANGE_EVENT));
}

function subscribeShortcutsEnabled(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SHORTCUTS_STORAGE_KEY) {
      listener();
    }
  };
  const onCustom = () => {
    listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SHORTCUTS_CHANGE_EVENT, onCustom);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SHORTCUTS_CHANGE_EVENT, onCustom);
  };
}

function getShortcutsServerSnapshot(): boolean {
  return true;
}

/**
 * React hook returning the synchronized keyboard shortcuts preference and a setter.
 */
export function useShortcutsEnabled(): readonly [
  boolean,
  (enabled: boolean) => void,
] {
  const enabled = useSyncExternalStore(
    subscribeShortcutsEnabled,
    readShortcutsEnabled,
    getShortcutsServerSnapshot,
  );
  const setEnabled = useCallback((next: boolean) => {
    writeShortcutsEnabled(next);
  }, []);
  return [enabled, setEnabled] as const;
}
