'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {Calculator, FlaskConical} from 'lucide-react';
import {getExamToolKeyShortcuts, resolveExamToolShortcut} from '../../lib/exam-tools-a11y.mjs';
import {LabReferencePanel} from './LabReferencePanel';
import {BasicCalculator} from './BasicCalculator';
import {useShortcutsEnabled} from './shortcuts-pref';

const DESKTOP_MEDIA_QUERY = '(min-width: 960px)';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    setIsDesktop(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input,select,textarea,[contenteditable=true],[contenteditable=""]'));
}

/**
 * Compact Labs and Calc toggle buttons + responsive LabReferencePanel and BasicCalculator.
 * Shared across FocusHeader (StudyFlow, QuizFlow, HuntFlow), ServerMockFlow, and MockExamFlow.
 */
export function ExamTools() {
  const isDesktop = useIsDesktop();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const keyShortcuts = getExamToolKeyShortcuts(shortcutsEnabled);
  const [labsOpen, setLabsOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const lastOpenedRef = useRef<'labs' | 'calc'>('labs');
  const labsTriggerRef = useRef<HTMLButtonElement>(null);
  const calcTriggerRef = useRef<HTMLButtonElement>(null);

  const restoreFocus = useCallback((tool: 'labs' | 'calc') => {
    const btn = tool === 'labs' ? labsTriggerRef.current : calcTriggerRef.current;
    btn?.focus();
    requestAnimationFrame(() => {
      if (document.activeElement !== btn) btn?.focus();
    });
  }, []);

  const closeLabs = useCallback(() => {
    setLabsOpen(false);
    restoreFocus('labs');
  }, [restoreFocus]);

  const closeCalc = useCallback(() => {
    setCalcOpen(false);
    restoreFocus('calc');
  }, [restoreFocus]);

  const toggleLabs = useCallback(() => {
    setLabsOpen((prev) => {
      const next = !prev;
      if (next) {
        lastOpenedRef.current = 'labs';
        if (!isDesktop) setCalcOpen(false);
      } else {
        restoreFocus('labs');
      }
      return next;
    });
  }, [isDesktop, restoreFocus]);

  const toggleCalc = useCallback(() => {
    setCalcOpen((prev) => {
      const next = !prev;
      if (next) {
        lastOpenedRef.current = 'calc';
        if (!isDesktop) setLabsOpen(false);
      } else {
        restoreFocus('calc');
      }
      return next;
    });
  }, [isDesktop, restoreFocus]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const intent = resolveExamToolShortcut(
        {
          key: event.key,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          isEditableTarget: isEditableTarget(event.target),
          focusInCalc: Boolean(active?.closest('[data-exam-tool="calculator"]')),
          focusInLabs: Boolean(active?.closest('[data-exam-tool="labs"]')),
        },
        {
          labsOpen,
          calcOpen,
          lastOpened: lastOpenedRef.current,
          shortcutsEnabled,
        },
      );

      if (!intent) return;
      event.preventDefault();

      switch (intent.type) {
        case 'close_calc':
          closeCalc();
          break;
        case 'close_labs':
          closeLabs();
          break;
        case 'toggle_labs':
          toggleLabs();
          break;
        case 'toggle_calc':
          toggleCalc();
          break;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [calcOpen, closeCalc, closeLabs, labsOpen, shortcutsEnabled, toggleCalc, toggleLabs]);

  return (
    <>
      <div className="et-triggers" role="group" aria-label="Exam tools">
        <button
          ref={labsTriggerRef}
          type="button"
          className="et-trigger"
          aria-pressed={labsOpen}
          aria-keyshortcuts={keyShortcuts.labs}
          onClick={toggleLabs}
        >
          <FlaskConical size={16} strokeWidth={1.75} aria-hidden="true" focusable="false" />
          <span>Labs</span>
        </button>
        <button
          ref={calcTriggerRef}
          type="button"
          className="et-trigger"
          aria-pressed={calcOpen}
          aria-keyshortcuts={keyShortcuts.calc}
          onClick={toggleCalc}
        >
          <Calculator size={16} strokeWidth={1.75} aria-hidden="true" focusable="false" />
          <span>Calc</span>
        </button>
      </div>

      <LabReferencePanel open={labsOpen} isDesktop={isDesktop} onClose={closeLabs} />
      <BasicCalculator open={calcOpen} isDesktop={isDesktop} onClose={closeCalc} />
    </>
  );
}
