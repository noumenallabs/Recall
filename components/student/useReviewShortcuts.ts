'use client';

import {useEffect} from 'react';
import type {Confidence} from '../ui/ConfidenceStrip';
import {resolveReviewShortcut} from '../../lib/review-shortcuts.mjs';
import {isReadingPopoverFocused} from '../../lib/reading-prefs';
import {useShortcutsEnabled} from './usePracticeSession';

export type ReviewShortcutOptions = {
  enabled: boolean;
  phase: 'read' | 'test' | 'reveal' | 'mock';
  optionCount: number;
  hasSelection: boolean;
  locked?: boolean;
  canAskConfidence?: boolean;
  canUndo?: boolean;
  canBury?: boolean;
  canSuspend?: boolean;
  onStartTest?: () => void;
  onSelectOption?: (index: number) => void;
  onEliminateOption?: (index: number) => void;
  onSelectConfidence?: (value: Confidence) => void;
  onSubmit?: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  onToggleMark?: () => void;
  onClear?: () => void;
  onUndo?: () => void;
  onBury?: () => void;
  onSuspend?: () => void;
};

function isEditableElement(target: HTMLElement | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input,select,textarea,[contenteditable=true],[contenteditable=""]'));
}

function isExamToolFocused(target: HTMLElement | null): boolean {
  const active = target ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
  if (!active) return false;
  return Boolean(active.closest('[data-exam-tool="calculator"],[data-exam-tool="labs"]'));
}

/**
 * Unified keyboard-shortcut hook shared by QuizFlow, StudyFlow, and ServerMockFlow
 * across read, test, reveal, and mock phases.
 */
export function useReviewShortcuts(options: ReviewShortcutOptions) {
  const [shortcutsEnabled] = useShortcutsEnabled();

  useEffect(() => {
    if (!options.enabled) return;

    function onKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      // Ignore shortcuts only while focus is inside [data-reading-popover="true"].
      if (isReadingPopoverFocused(target)) return;
      const examCalcCoexists =
        event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'c' &&
        Boolean(document.querySelector('[aria-keyshortcuts="Shift+C"]'));
      const intent = resolveReviewShortcut(
        {
          key: event.key,
          code: event.code,
          defaultPrevented: event.defaultPrevented || examCalcCoexists,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          isEditableTarget: isEditableElement(target),
          isToolFocused: isExamToolFocused(target),
          isInteractiveTarget: Boolean(target?.closest('button,a,summary')),
          isConfidenceRadio: target?.getAttribute('role') === 'radio',
        },
        {
          phase: options.phase,
          optionCount: options.optionCount,
          hasSelection: options.hasSelection,
          locked: options.locked,
          canAskConfidence: options.canAskConfidence,
          canUndo: options.canUndo,
          canBury: options.canBury,
          canSuspend: options.canSuspend,
          shortcutsEnabled,
        },
      );

      if (!intent) return;
      event.preventDefault();

      switch (intent.type) {
        case 'start_test':
          options.onStartTest?.();
          break;
        case 'option':
          options.onSelectOption?.(intent.index);
          break;
        case 'eliminate_option':
          options.onEliminateOption?.(intent.index);
          break;
        case 'confidence':
          options.onSelectConfidence?.(intent.value);
          break;
        case 'submit':
          options.onSubmit?.();
          break;
        case 'next':
          options.onNext?.();
          break;
        case 'prev':
          options.onPrev?.();
          break;
        case 'toggle_mark':
          options.onToggleMark?.();
          break;
        case 'clear':
          options.onClear?.();
          break;
        case 'undo':
          options.onUndo?.();
          break;
        case 'bury':
          options.onBury?.();
          break;
        case 'suspend':
          options.onSuspend?.();
          break;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });
}
