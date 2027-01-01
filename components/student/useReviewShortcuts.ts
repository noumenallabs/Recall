'use client';

import {useEffect, useRef} from 'react';
import type {Confidence} from '../ui/ConfidenceStrip';
import {resolveReviewShortcut} from '../../lib/review-shortcuts.mjs';
import {isReadingPopoverFocused} from '../../lib/reading-prefs';
import {hasOpenModal, isEditableTarget, isExamToolTarget, isHighlightModeActive, isQuestionNavigatorOpen} from './shortcut-guards';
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

/**
 * Unified keyboard-shortcut hook shared by QuizFlow, StudyFlow, and ServerMockFlow
 * across read, test, reveal, and mock phases.
 */
export function useReviewShortcuts(options: ReviewShortcutOptions) {
  const [shortcutsEnabled] = useShortcutsEnabled();
  const latestRef = useRef({options, shortcutsEnabled});
  latestRef.current = {options, shortcutsEnabled};

  useEffect(() => {
    if (!options.enabled) return;

    function onKeyDown(event: KeyboardEvent) {
      const {options: currentOptions, shortcutsEnabled} = latestRef.current;
      const target = event.target instanceof HTMLElement ? event.target : null;
      // The reading popover only blocks shortcuts while focus is inside it.
      if (hasOpenModal() || isReadingPopoverFocused(target) || isHighlightModeActive() || isQuestionNavigatorOpen()) return;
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
          isEditableTarget: isEditableTarget(target),
          isToolFocused: isExamToolTarget(target),
          isInteractiveTarget: Boolean(target?.closest('button,a,summary')),
          isConfidenceRadio: target?.getAttribute('role') === 'radio',
        },
        {
          phase: currentOptions.phase,
          optionCount: currentOptions.optionCount,
          hasSelection: currentOptions.hasSelection,
          locked: currentOptions.locked,
          canAskConfidence: currentOptions.canAskConfidence,
          canUndo: currentOptions.canUndo,
          canBury: currentOptions.canBury,
          canSuspend: currentOptions.canSuspend,
          shortcutsEnabled,
        },
      );

      if (!intent) return;
      event.preventDefault();

      switch (intent.type) {
        case 'start_test':
          currentOptions.onStartTest?.();
          break;
        case 'option':
          currentOptions.onSelectOption?.(intent.index);
          break;
        case 'eliminate_option':
          currentOptions.onEliminateOption?.(intent.index);
          break;
        case 'confidence':
          currentOptions.onSelectConfidence?.(intent.value);
          break;
        case 'submit':
          currentOptions.onSubmit?.();
          break;
        case 'next':
          currentOptions.onNext?.();
          break;
        case 'prev':
          currentOptions.onPrev?.();
          break;
        case 'toggle_mark':
          currentOptions.onToggleMark?.();
          break;
        case 'clear':
          currentOptions.onClear?.();
          break;
        case 'undo':
          currentOptions.onUndo?.();
          break;
        case 'bury':
          currentOptions.onBury?.();
          break;
        case 'suspend':
          currentOptions.onSuspend?.();
          break;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [options.enabled]);
}
