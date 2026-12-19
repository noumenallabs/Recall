'use client';

import {useCallback, useEffect, useRef, useSyncExternalStore} from 'react';
import type {Confidence} from '../ui';

export const SHORTCUTS_STORAGE_KEY = 'recall.shortcuts.v1';
export const SHORTCUTS_CHANGE_EVENT = 'recall:shortcuts-change';
export const DEFAULT_SHORTCUTS_CONTAINER = '.q2-question';

// Fallback used only when localStorage throws (e.g. private browsing or restricted storage).
let memoryFallback: boolean | null = null;

/**
 * Reads the persisted keyboard shortcuts preference from localStorage.
 * Defaults to `true` when unset, invalid, on the server, or if storage is blocked.
 */
export function readShortcutsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (raw === null) return true;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'boolean') return parsed;
    return true;
  } catch {
    return memoryFallback ?? true;
  }
}

/**
 * Persists the keyboard shortcuts preference to localStorage and notifies
 * listeners in the current tab.
 */
export function writeShortcutsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(enabled));
    memoryFallback = null;
  } catch {
    // Ignore storage quota or private-mode errors calmly; keep session fallback.
    memoryFallback = enabled;
  }
  window.dispatchEvent(new Event(SHORTCUTS_CHANGE_EVENT));
}

function subscribeShortcutsEnabled(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SHORTCUTS_STORAGE_KEY) {
      listener();
    }
  };
  const onCustom = () => {
    listener();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(SHORTCUTS_CHANGE_EVENT, onCustom);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(SHORTCUTS_CHANGE_EVENT, onCustom);
  };
}

function getServerSnapshot(): boolean {
  return true;
}

/**
 * React hook returning the synchronized keyboard shortcuts preference and a setter.
 */
export function useShortcutsEnabled(): readonly [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(
    subscribeShortcutsEnabled,
    readShortcutsEnabled,
    getServerSnapshot,
  );
  const setEnabled = useCallback((next: boolean) => {
    writeShortcutsEnabled(next);
  }, []);
  return [enabled, setEnabled] as const;
}

export interface UseQuestionShortcutsOptions {
  /** Whether the keyboard listener is active (e.g. false when finished or not in question phase). */
  enabled: boolean;
  /** Whether the current question has been revealed/graded. */
  revealed: boolean;
  /** Whether answer selection is locked (e.g. a submission request is already in flight). */
  locked?: boolean;
  /** Number of options on the current question. */
  optionCount: number;
  /** Called when a numeric (1-9) or letter (A-H) option shortcut is triggered. */
  onSelectOption: (index: number) => void;
  /** Enable A-H letter shortcuts for option selection (default false). */
  allowLetterOptions?: boolean;
  /** Called when S, U, or G confidence shortcut is triggered. */
  onSelectConfidence?: (confidence: Confidence) => void;
  /** Whether confidence shortcuts may fire (e.g. after at least one option is chosen). */
  canSelectConfidence?: boolean;
  /** Called on Enter when not yet revealed. */
  onCheck: () => void;
  /** Called on Enter when revealed. */
  onAdvance: () => void;
  /**
   * Optional CSS selector scoping single-character shortcuts to events inside a matching container.
   * Defaults to `.q2-question` to match QuestionView. Pass `null` for global window scope.
   */
  containerSelector?: string | null;
}

/**
 * Shared keyboard shortcut hook for student question flows.
 * - `Enter` submits (Check) or advances (Next), preserving native Enter on interactive controls.
 * - Single-character shortcuts (`1`-`9`, optional `A`-`H`, optional `S`/`U`/`G`) are gated on
 *   the persisted `recall.shortcuts.v1` preference and optional container scope.
 */
export function useQuestionShortcuts(options: UseQuestionShortcutsOptions): boolean {
  const [shortcutsEnabled] = useShortcutsEnabled();
  const stateRef = useRef({options, shortcutsEnabled});
  stateRef.current = {options, shortcutsEnabled};

  const {enabled} = options;

  useEffect(() => {
    if (!enabled) return;

    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target instanceof HTMLElement ? event.target : null;
      const textField =
        target?.isContentEditable ||
        Boolean(target?.closest('input,select,textarea,[contenteditable=true]'));
      if (textField) return;

      const {options: current, shortcutsEnabled: charShortcutsOn} = stateRef.current;

      if (event.key === 'Enter') {
        const interactive = target?.closest('button,a,summary');
        const onConfidence = target?.getAttribute('role') === 'radio';
        if (!onConfidence && interactive) return;
        event.preventDefault();
        if (current.revealed) current.onAdvance();
        else current.onCheck();
        return;
      }

      if (!charShortcutsOn || current.revealed || current.locked) return;

      const selector =
        current.containerSelector === undefined
          ? DEFAULT_SHORTCUTS_CONTAINER
          : current.containerSelector;
      if (selector !== null && !target?.closest(selector)) return;

      if (/^[1-9]$/.test(event.key)) {
        const i = Number(event.key) - 1;
        if (i < current.optionCount) {
          event.preventDefault();
          current.onSelectOption(i);
        }
        return;
      }

      const lower = event.key.toLowerCase();
      if (current.allowLetterOptions && lower >= 'a' && lower <= 'h') {
        const i = lower.charCodeAt(0) - 97;
        if (i < current.optionCount) {
          event.preventDefault();
          current.onSelectOption(i);
        }
        return;
      }

      if (
        current.onSelectConfidence &&
        current.canSelectConfidence &&
        (lower === 's' || lower === 'u' || lower === 'g')
      ) {
        event.preventDefault();
        current.onSelectConfidence(
          lower === 's' ? 'sure' : lower === 'u' ? 'unsure' : 'guess',
        );
      }
    }

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);

  return shortcutsEnabled;
}
