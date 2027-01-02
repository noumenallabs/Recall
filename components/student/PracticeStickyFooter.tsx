'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import {BookOpen, ChevronLeft, Clock, EyeOff, Flag, MoreHorizontal, PauseCircle, RotateCcw, StickyNote} from 'lucide-react';
import {Button} from '../ui/Button';
import {Sheet} from '../ui/Sheet';
import {getFooterShortcuts} from '../../lib/review-shortcuts.mjs';
import {useStickyFooterHeight} from './useStickyFooterHeight';

export type PracticeStickyFooterPhase = 'read' | 'test' | 'reveal' | 'deferred';
export type PracticeMorePanel = 'note' | 'sources' | 'report' | 'history';

export type PracticeFooterDraftGuard = {
  message: string;
  allowKeepDraft?: boolean;
  onReview: () => void;
  onKeepAndContinue?: () => void;
  onDiscardAndContinue: () => void;
  onCancel: () => void;
};

const MORE_SHEET_FALLBACK_FOCUS = ['.q2-sticky__more', 'main', '[role="main"]', 'h1'] as const;

const SUBVIEW_TITLES: Record<PracticeMorePanel, string> = {
  note: 'Your note',
  sources: 'Sources',
  report: 'Report an issue',
  history: 'Scheduling & history',
};

export type PracticeStickyFooterProps = {
  phase: PracticeStickyFooterPhase;
  showShortcuts?: boolean;
  dueText?: string | null;
  statusNote?: string | null;
  error?: string | null;
  actionNotice?: string | null;
  /** Inline skip/pause banner with its own undo control. */
  actionBanner?: ReactNode;
  beforePrimary?: ReactNode;

  canUndo?: boolean;
  canBury?: boolean;
  canSuspend?: boolean;
  actionBusy?: 'undo' | 'bury' | 'suspend' | null;
  onUndo?: () => void;
  onBury?: () => void;
  onSuspend?: () => void;

  sourcesOpen?: boolean;
  reportOpen?: boolean;
  historyOpen?: boolean;
  onToggleSources?: () => void;
  onToggleReport?: () => void;
  onToggleHistory?: () => void;
  noteOpen?: boolean;
  hasNote?: boolean;
  hasUnsavedNote?: boolean;
  hasUnsavedReport?: boolean;
  onDiscardNoteDraft?: () => void;
  onDiscardReportDraft?: () => void;
  draftGuard?: PracticeFooterDraftGuard | null;
  openMenuRequest?: number;
  onToggleNote?: () => void;
  notePanel?: ReactNode;
  sourcesPanel?: ReactNode;
  reportPanel?: ReactNode;
  historyPanel?: ReactNode;
  /** Changing this key (e.g. active itemId) resets any open sheet state. */
  sheetResetKey?: string | number;
  preview?: boolean;

  canPrev?: boolean;
  onPrev?: () => void;

  primaryLabel: string;
  primaryDisabled?: boolean;
  primaryLoading?: boolean;
  onPrimary: () => void;
};

/**
 * Shared sticky footer for practice and study sessions.
 * Keeps the metadata bar to a single unwrapped row (review timing, Undo, More) above the primary CTA,
 * places passive disclosures and queue actions in a grouped Sheet, and publishes --sticky-footer-h.
 */
export function PracticeStickyFooter({
  phase,
  showShortcuts = true,
  dueText = null,
  statusNote = null,
  error = null,
  actionNotice = null,
  actionBanner = null,
  beforePrimary = null,
  canUndo = false,
  canBury = false,
  canSuspend = false,
  actionBusy = null,
  onUndo,
  onBury,
  onSuspend,
  sourcesOpen = false,
  reportOpen = false,
  historyOpen = false,
  onToggleSources,
  onToggleReport,
  onToggleHistory,
  noteOpen = false,
  hasNote = false,
  hasUnsavedNote = false,
  hasUnsavedReport = false,
  onDiscardNoteDraft,
  onDiscardReportDraft,
  draftGuard = null,
  openMenuRequest = 0,
  onToggleNote,
  notePanel = null,
  sourcesPanel = null,
  reportPanel = null,
  historyPanel = null,
  sheetResetKey,
  preview = false,
  canPrev = false,
  onPrev,
  primaryLabel,
  primaryDisabled = false,
  primaryLoading = false,
  onPrimary,
}: PracticeStickyFooterProps) {
  const footerRef = useStickyFooterHeight<HTMLDivElement>();
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const subviewBodyRef = useRef<HTMLDivElement>(null);
  const noteRowRef = useRef<HTMLButtonElement>(null);
  const sourcesRowRef = useRef<HTMLButtonElement>(null);
  const reportRowRef = useRef<HTMLButtonElement>(null);
  const historyRowRef = useRef<HTMLButtonElement>(null);
  const keepEditingBtnRef = useRef<HTMLButtonElement>(null);
  const reviewDraftBtnRef = useRef<HTMLButtonElement>(null);
  const returnFocusPanelRef = useRef<PracticeMorePanel | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingSubviewExit, setPendingSubviewExit] = useState<'back' | 'close' | null>(null);

  const shortcuts = getFooterShortcuts(phase);
  // Enter always works, even with single-key shortcuts turned off in Settings; Space does not.
  const primaryShortcut = showShortcuts ? shortcuts.primary : {label: 'Enter', aria: 'Enter'};
  const showUndo = phase === 'reveal' && canUndo && Boolean(onUndo);
  const showSources = phase === 'reveal' && Boolean(onToggleSources);
  const showReport = phase === 'reveal' && !preview && Boolean(onToggleReport);
  const showNote = phase === 'reveal' && Boolean(onToggleNote);
  const showHistory = phase !== 'deferred' && Boolean(onToggleHistory);
  const showBury = phase !== 'deferred' && canBury && Boolean(onBury);
  const showSuspend = phase !== 'deferred' && canSuspend && Boolean(onSuspend);

  const hasCardInfo = showNote || showSources || showReport || showHistory;
  const hasQueueActions = showBury || showSuspend;
  const hasMoreActions = hasCardInfo || hasQueueActions;
  const showMetaRow = phase !== 'deferred' && (Boolean(dueText) || showUndo || hasMoreActions);

  const activePanel: PracticeMorePanel | null =
    showNote && noteOpen && notePanel
      ? 'note'
      : showHistory && historyOpen && historyPanel
        ? 'history'
        : showSources && sourcesOpen && sourcesPanel
          ? 'sources'
          : showReport && reportOpen && reportPanel
            ? 'report'
            : null;

  const sheetOpen = menuOpen || activePanel !== null;
  const currentView: 'menu' | PracticeMorePanel = activePanel ?? 'menu';
  const noteDirty = showNote && hasUnsavedNote;
  const reportDirty = showReport && hasUnsavedReport;
  const hasAnyUnsavedDraft = noteDirty || reportDirty;
  const activePanelDirty = (activePanel === 'note' && noteDirty) || (activePanel === 'report' && reportDirty);

  useEffect(() => {
    setMenuOpen(false);
    setPendingSubviewExit(null);
    returnFocusPanelRef.current = null;
  }, [phase, sheetResetKey]);

  useEffect(() => {
    if (openMenuRequest > 0) {
      setMenuOpen(true);
    }
  }, [openMenuRequest]);

  useEffect(() => {
    if (!activePanel || !activePanelDirty) {
      setPendingSubviewExit(null);
    }
  }, [activePanel, activePanelDirty]);

  useEffect(() => {
    if (pendingSubviewExit) {
      keepEditingBtnRef.current?.focus({preventScroll: true});
    }
  }, [pendingSubviewExit]);

  useEffect(() => {
    if (draftGuard) {
      reviewDraftBtnRef.current?.focus({preventScroll: true});
    }
  }, [draftGuard]);

  useEffect(() => {
    if (!sheetOpen) return;
    if (currentView === 'menu') {
      const targetPanel = returnFocusPanelRef.current;
      if (!targetPanel) return;
      returnFocusPanelRef.current = null;
      const targetRow =
        targetPanel === 'note'
          ? noteRowRef.current
          : targetPanel === 'history'
            ? historyRowRef.current
            : targetPanel === 'sources'
              ? sourcesRowRef.current
              : reportRowRef.current;
      targetRow?.focus({preventScroll: true});
      return;
    }
    if (currentView === 'note') {
      subviewBodyRef.current?.querySelector<HTMLElement>('textarea')?.focus({preventScroll: true});
    } else if (currentView === 'report') {
      const firstControl = subviewBodyRef.current?.querySelector<HTMLElement>('select, textarea, input, button, a[href]');
      (firstControl ?? backButtonRef.current)?.focus({preventScroll: true});
    } else if (currentView === 'sources' || currentView === 'history') {
      backButtonRef.current?.focus({preventScroll: true});
    }
  }, [currentView, sheetOpen]);

  function clearActivePanel(panel: PracticeMorePanel | null) {
    if (panel === 'note') onToggleNote?.();
    else if (panel === 'history') onToggleHistory?.();
    else if (panel === 'sources') onToggleSources?.();
    else if (panel === 'report') onToggleReport?.();
  }

  function handleBeforeSheetClose(): boolean {
    if (activePanel && activePanelDirty) {
      setPendingSubviewExit('close');
      return false;
    }
    return true;
  }

  function handleSheetClose() {
    setMenuOpen(false);
    setPendingSubviewExit(null);
    returnFocusPanelRef.current = null;
    clearActivePanel(activePanel);
  }

  function openPanel(panel: PracticeMorePanel) {
    setPendingSubviewExit(null);
    draftGuard?.onCancel();
    if (panel === 'note') {
      if (notePanel) {
        setMenuOpen(false);
        if (!noteOpen) onToggleNote?.();
      } else {
        runAndClose(onToggleNote);
      }
      return;
    }
    if (panel === 'history') {
      if (historyPanel) {
        setMenuOpen(false);
        if (!historyOpen) onToggleHistory?.();
      } else {
        runAndClose(onToggleHistory);
      }
      return;
    }
    if (panel === 'sources') {
      if (sourcesPanel) {
        setMenuOpen(false);
        if (!sourcesOpen) onToggleSources?.();
      } else {
        runAndClose(onToggleSources);
      }
      return;
    }
    if (reportPanel) {
      setMenuOpen(false);
      if (!reportOpen) onToggleReport?.();
    } else {
      runAndClose(onToggleReport);
    }
  }

  function handleBackToMenu() {
    if (!activePanel) return;
    if (activePanelDirty) {
      setPendingSubviewExit('back');
      return;
    }
    returnFocusPanelRef.current = activePanel;
    setMenuOpen(true);
    clearActivePanel(activePanel);
  }

  function handleKeepEditing() {
    setPendingSubviewExit(null);
    if (activePanel === 'note') {
      subviewBodyRef.current?.querySelector<HTMLElement>('textarea')?.focus({preventScroll: true});
    } else if (activePanel === 'report') {
      const firstControl = subviewBodyRef.current?.querySelector<HTMLElement>('select, textarea, input, button, a[href]');
      (firstControl ?? backButtonRef.current)?.focus({preventScroll: true});
    }
  }

  function finishPendingSubviewExit(discard: boolean) {
    const intent = pendingSubviewExit;
    const panel = activePanel;
    setPendingSubviewExit(null);
    if (!panel || !intent) return;
    if (discard) {
      if (panel === 'note') onDiscardNoteDraft?.();
      else if (panel === 'report') onDiscardReportDraft?.();
    }
    if (intent === 'back') {
      returnFocusPanelRef.current = panel;
      setMenuOpen(true);
      clearActivePanel(panel);
    } else {
      setMenuOpen(false);
      returnFocusPanelRef.current = null;
      clearActivePanel(panel);
    }
  }

  function handlePrimaryClick() {
    onPrimary();
  }

  function runAndClose(action?: () => void) {
    setMenuOpen(false);
    setPendingSubviewExit(null);
    returnFocusPanelRef.current = null;
    clearActivePanel(activePanel);
    action?.();
  }

  const sheetTitle = activePanel ? SUBVIEW_TITLES[activePanel] : 'More options';
  const sheetLeading = activePanel ? (
    <button
      ref={backButtonRef}
      type="button"
      className="q2-more-sheet__back"
      aria-label="Back to More options"
      onClick={handleBackToMenu}
    >
      <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
      <span>Back</span>
    </button>
  ) : null;

  return (
    <>
      <div ref={footerRef} className="student-sticky q2-sticky">
        {error ? (
          <p className="student-error" role="alert">
            {error}
          </p>
        ) : null}
        {actionNotice ? (
          <p className="student-notice" role="status">
            {actionNotice}
          </p>
        ) : null}
        {actionBanner}
        {beforePrimary}
        {statusNote ? (
          <p className="ui-small student-muted" role="status" aria-live="polite">
            {statusNote}
          </p>
        ) : null}

        {draftGuard ? (
          <div className="mp-note-panel__guard q2-sticky__draft-guard ui-popover-enter" role="status" aria-live="polite">
            <span className="mp-note-panel__guard-text">{draftGuard.message}</span>
            <div className="mp-note-panel__guard-actions">
              <button
                ref={reviewDraftBtnRef}
                type="button"
                className="mp-note-panel__guard-btn"
                onClick={draftGuard.onReview}
              >
                Review draft
              </button>
              {draftGuard.allowKeepDraft && draftGuard.onKeepAndContinue ? (
                <button
                  type="button"
                  className="mp-note-panel__guard-btn"
                  onClick={draftGuard.onKeepAndContinue}
                >
                  Keep draft &amp; move
                </button>
              ) : null}
              <button
                type="button"
                className="mp-note-panel__guard-btn mp-note-panel__guard-btn--danger"
                onClick={draftGuard.onDiscardAndContinue}
              >
                Discard &amp; continue
              </button>
              <button
                type="button"
                className="mp-note-panel__guard-btn"
                onClick={draftGuard.onCancel}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {showMetaRow ? (
          <div className="q2-sticky__meta">
            <span className="q2-sticky__due">
              {dueText ? (
                <>
                  <Clock size={15} strokeWidth={1.7} aria-hidden="true" className="q2-sticky__due-icon" />
                  <span className="q2-sticky__due-text">Review again {dueText}</span>
                </>
              ) : null}
            </span>
            <span className="q2-sticky__actions">
              {showUndo ? (
                <button
                  type="button"
                  className="q2-sticky__link"
                  disabled={Boolean(actionBusy)}
                  aria-keyshortcuts={showShortcuts ? shortcuts.undo?.aria : undefined}
                  onClick={onUndo}
                >
                  <RotateCcw size={15} strokeWidth={1.7} aria-hidden="true" />
                  <span>{actionBusy === 'undo' ? 'Undoing…' : 'Undo'}</span>
                  {showShortcuts && shortcuts.undo ? (
                    <kbd className="mp-kbd" aria-hidden="true">
                      {shortcuts.undo.label}
                    </kbd>
                  ) : null}
                </button>
              ) : null}
              {hasMoreActions ? (
                <button
                  type="button"
                  className={hasAnyUnsavedDraft ? 'q2-sticky__more q2-sticky__more--draft' : 'q2-sticky__more'}
                  aria-label={hasAnyUnsavedDraft ? 'More options, unsaved draft' : 'More options'}
                  aria-haspopup="dialog"
                  aria-expanded={sheetOpen}
                  onClick={() => {
                    draftGuard?.onCancel();
                    setMenuOpen(true);
                  }}
                >
                  <MoreHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />
                  <span>More</span>
                  {hasAnyUnsavedDraft ? <span className="q2-sticky__more-dot" aria-hidden="true" /> : null}
                </button>
              ) : null}
            </span>
          </div>
        ) : null}

        {onPrev ? (
          <div className="q2-sticky__cta-row">
            <Button
              variant="secondary"
              size="lg"
              className="q2-sticky__prev"
              disabled={!canPrev}
              onClick={onPrev}
              aria-keyshortcuts={showShortcuts ? 'p' : undefined}
            >
              Previous
              {showShortcuts ? (
                <kbd className="mp-kbd" aria-hidden="true">
                  P
                </kbd>
              ) : null}
            </Button>
            <Button
              size="lg"
              className="student-cta q2-sticky__btn"
              disabled={primaryDisabled}
              loading={primaryLoading}
              onClick={handlePrimaryClick}
              aria-keyshortcuts={primaryShortcut.aria}
            >
              {primaryLabel}
              <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">
                {primaryShortcut.label}
              </kbd>
            </Button>
          </div>
        ) : (
          <Button
            size="lg"
            className="student-cta q2-sticky__btn"
            disabled={primaryDisabled}
            loading={primaryLoading}
            onClick={handlePrimaryClick}
            aria-keyshortcuts={primaryShortcut.aria}
          >
            {primaryLabel}
            <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">
              {primaryShortcut.label}
            </kbd>
          </Button>
        )}
      </div>

      {hasMoreActions ? (
        <Sheet
          open={sheetOpen}
          onClose={handleSheetClose}
          beforeClose={handleBeforeSheetClose}
          title={sheetTitle}
          leading={sheetLeading}
          className="q2-more-sheet"
          fallbackFocusSelector={MORE_SHEET_FALLBACK_FOCUS}
        >
          {activePanel ? (
            <div ref={subviewBodyRef} className="q2-more-sheet__subview">
              {pendingSubviewExit && activePanelDirty ? (
                <div className="mp-note-panel__guard q2-more-sheet__guard ui-popover-enter" role="status" aria-live="polite">
                  <span className="mp-note-panel__guard-text">
                    {activePanel === 'note' ? 'Unsaved note draft' : 'Unsaved issue report'}
                  </span>
                  <div className="mp-note-panel__guard-actions">
                    <button
                      ref={keepEditingBtnRef}
                      type="button"
                      className="mp-note-panel__guard-btn"
                      onClick={handleKeepEditing}
                    >
                      Keep editing
                    </button>
                    <button
                      type="button"
                      className="mp-note-panel__guard-btn"
                      onClick={() => finishPendingSubviewExit(false)}
                    >
                      Keep draft
                    </button>
                    <button
                      type="button"
                      className="mp-note-panel__guard-btn mp-note-panel__guard-btn--danger"
                      onClick={() => finishPendingSubviewExit(true)}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              ) : null}
              {activePanel === 'note'
                ? notePanel
                : activePanel === 'history'
                  ? historyPanel
                  : activePanel === 'sources'
                    ? sourcesPanel
                    : reportPanel}
            </div>
          ) : (
            <div className="q2-more-sheet__sections">
              {hasCardInfo ? (
                <section className="q2-more-sheet__group" aria-labelledby="q2-more-info-heading">
                  <h3 id="q2-more-info-heading" className="q2-more-sheet__heading">
                    Card info
                  </h3>
                  <div className="q2-more-sheet__list">
                    {showNote ? (
                      <button
                        ref={noteRowRef}
                        type="button"
                        className="q2-more-sheet__row"
                        aria-expanded={notePanel ? undefined : noteOpen}
                        onClick={() => openPanel('note')}
                      >
                        <span className="q2-more-sheet__row-main">
                          <StickyNote size={16} strokeWidth={1.7} aria-hidden="true" />
                          <span>{hasNote ? 'Edit note' : 'Add note'}</span>
                        </span>
                        {noteDirty ? <span className="q2-more-sheet__badge">Unsaved</span> : null}
                      </button>
                    ) : null}
                    {showHistory ? (
                      <button
                        ref={historyRowRef}
                        type="button"
                        className="q2-more-sheet__row"
                        aria-expanded={historyPanel ? undefined : historyOpen}
                        onClick={() => openPanel('history')}
                      >
                        <span className="q2-more-sheet__row-main">
                          <Clock size={16} strokeWidth={1.7} aria-hidden="true" />
                          <span>Scheduling &amp; history</span>
                        </span>
                      </button>
                    ) : null}
                    {showSources ? (
                      <button
                        ref={sourcesRowRef}
                        type="button"
                        className="q2-more-sheet__row"
                        aria-expanded={sourcesPanel ? undefined : sourcesOpen}
                        onClick={() => openPanel('sources')}
                      >
                        <span className="q2-more-sheet__row-main">
                          <BookOpen size={16} strokeWidth={1.7} aria-hidden="true" />
                          <span>Sources</span>
                        </span>
                      </button>
                    ) : null}
                    {showReport ? (
                      <button
                        ref={reportRowRef}
                        type="button"
                        className="q2-more-sheet__row"
                        aria-expanded={reportPanel ? undefined : reportOpen}
                        onClick={() => openPanel('report')}
                      >
                        <span className="q2-more-sheet__row-main">
                          <Flag size={16} strokeWidth={1.7} aria-hidden="true" />
                          <span>Report</span>
                        </span>
                        {reportDirty ? <span className="q2-more-sheet__badge">Unsaved</span> : null}
                      </button>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {hasQueueActions ? (
                <section className="q2-more-sheet__group" aria-labelledby="q2-more-queue-heading">
                  <h3 id="q2-more-queue-heading" className="q2-more-sheet__heading">
                    Queue actions
                  </h3>
                  <div className="q2-more-sheet__list">
                    {showBury ? (
                      <button
                        type="button"
                        className="q2-more-sheet__row q2-more-sheet__row--caution"
                        disabled={Boolean(actionBusy)}
                        aria-keyshortcuts={showShortcuts ? shortcuts.bury?.aria : undefined}
                        onClick={() => runAndClose(onBury)}
                      >
                        <span className="q2-more-sheet__row-main">
                          <EyeOff size={16} strokeWidth={1.7} aria-hidden="true" />
                          <span>{actionBusy === 'bury' ? 'Skipping…' : 'Skip today'}</span>
                        </span>
                        {showShortcuts && shortcuts.bury ? (
                          <kbd className="mp-kbd" aria-hidden="true">
                            {shortcuts.bury.label}
                          </kbd>
                        ) : null}
                      </button>
                    ) : null}
                    {showSuspend ? (
                      <button
                        type="button"
                        className="q2-more-sheet__row q2-more-sheet__row--caution"
                        disabled={Boolean(actionBusy)}
                        aria-keyshortcuts={showShortcuts ? shortcuts.suspend?.aria : undefined}
                        onClick={() => runAndClose(onSuspend)}
                      >
                        <span className="q2-more-sheet__row-main">
                          <PauseCircle size={16} strokeWidth={1.7} aria-hidden="true" />
                          <span>{actionBusy === 'suspend' ? 'Pausing…' : 'Pause card'}</span>
                        </span>
                        {showShortcuts && shortcuts.suspend ? (
                          <kbd className="mp-kbd" aria-hidden="true">
                            {shortcuts.suspend.label}
                          </kbd>
                        ) : null}
                      </button>
                    ) : null}
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </Sheet>
      ) : null}
    </>
  );
}
