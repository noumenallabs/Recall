"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  ChevronLeft,
  Clock,
  EyeOff,
  Flag,
  MoreHorizontal,
  PauseCircle,
  RotateCcw,
  StickyNote,
} from "lucide-react";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { getFooterShortcuts } from "../../lib/review-shortcuts.mjs";

export type PracticeStickyFooterPhase = "read" | "test" | "reveal" | "deferred";
export type PracticeMorePanel = "note" | "sources" | "report";

const MORE_SHEET_FALLBACK_FOCUS = [
  ".q2-sticky__more",
  "main",
  '[role="main"]',
  "h1",
] as const;

const SUBVIEW_TITLES: Record<PracticeMorePanel, string> = {
  note: "Your note",
  sources: "Sources",
  report: "Report an issue",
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
  actionBusy?: "undo" | "bury" | "suspend" | null;
  onUndo?: () => void;
  onBury?: () => void;
  onSuspend?: () => void;

  sourcesOpen?: boolean;
  reportOpen?: boolean;
  onToggleSources?: () => void;
  onToggleReport?: () => void;
  noteOpen?: boolean;
  hasNote?: boolean;
  onToggleNote?: () => void;
  notePanel?: ReactNode;
  sourcesPanel?: ReactNode;
  reportPanel?: ReactNode;
  /** Changing this key (e.g. active itemId) resets any open sheet state. */
  sheetResetKey?: string | number;
  preview?: boolean;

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
  onToggleSources,
  onToggleReport,
  noteOpen = false,
  hasNote = false,
  onToggleNote,
  notePanel = null,
  sourcesPanel = null,
  reportPanel = null,
  sheetResetKey,
  preview = false,
  primaryLabel,
  primaryDisabled = false,
  primaryLoading = false,
  onPrimary,
}: PracticeStickyFooterProps) {
  const footerRef = useRef<HTMLDivElement>(null);
  const backButtonRef = useRef<HTMLButtonElement>(null);
  const subviewBodyRef = useRef<HTMLDivElement>(null);
  const noteRowRef = useRef<HTMLButtonElement>(null);
  const sourcesRowRef = useRef<HTMLButtonElement>(null);
  const reportRowRef = useRef<HTMLButtonElement>(null);
  const returnFocusPanelRef = useRef<PracticeMorePanel | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const shortcuts = getFooterShortcuts(phase);
  // Enter always works, even with single-key shortcuts turned off in Settings; Space does not.
  const primaryShortcut = showShortcuts
    ? shortcuts.primary
    : { label: "Enter", aria: "Enter" };
  const showUndo = phase === "reveal" && canUndo && Boolean(onUndo);
  const showSources = phase === "reveal" && Boolean(onToggleSources);
  const showReport = phase === "reveal" && !preview && Boolean(onToggleReport);
  const showNote = phase === "reveal" && Boolean(onToggleNote);
  const showBury = phase !== "deferred" && canBury && Boolean(onBury);
  const showSuspend = phase !== "deferred" && canSuspend && Boolean(onSuspend);

  const hasCardInfo = showNote || showSources || showReport;
  const hasQueueActions = showBury || showSuspend;
  const hasMoreActions = hasCardInfo || hasQueueActions;
  const showMetaRow =
    phase !== "deferred" && (Boolean(dueText) || showUndo || hasMoreActions);

  const activePanel: PracticeMorePanel | null =
    showNote && noteOpen && notePanel
      ? "note"
      : showSources && sourcesOpen && sourcesPanel
        ? "sources"
        : showReport && reportOpen && reportPanel
          ? "report"
          : null;

  const sheetOpen = menuOpen || activePanel !== null;
  const currentView: "menu" | PracticeMorePanel = activePanel ?? "menu";

  useEffect(() => {
    setMenuOpen(false);
    returnFocusPanelRef.current = null;
  }, [phase, sheetResetKey]);

  useEffect(() => {
    if (!sheetOpen) return;
    if (currentView === "menu") {
      const targetPanel = returnFocusPanelRef.current;
      if (!targetPanel) return;
      returnFocusPanelRef.current = null;
      const targetRow =
        targetPanel === "note"
          ? noteRowRef.current
          : targetPanel === "sources"
            ? sourcesRowRef.current
            : reportRowRef.current;
      targetRow?.focus({ preventScroll: true });
      return;
    }
    if (currentView === "note") {
      subviewBodyRef.current
        ?.querySelector<HTMLElement>("textarea")
        ?.focus({ preventScroll: true });
    } else if (currentView === "report") {
      const firstControl = subviewBodyRef.current?.querySelector<HTMLElement>(
        "select, textarea, input, button, a[href]",
      );
      (firstControl ?? backButtonRef.current)?.focus({ preventScroll: true });
    } else if (currentView === "sources") {
      backButtonRef.current?.focus({ preventScroll: true });
    }
  }, [currentView, sheetOpen]);

  useEffect(() => {
    const el = footerRef.current;
    if (!el) return;
    const container =
      (el.closest(".student-main") as HTMLElement | null) ?? el.parentElement;
    const root = document.documentElement;

    const syncHeight = () => {
      const measured = Math.ceil(el.getBoundingClientRect().height);
      if (measured <= 0) return;
      const value = `${measured}px`;
      container?.style.setProperty("--sticky-footer-h", value);
      root.style.setProperty("--sticky-footer-h", value);
    };

    syncHeight();

    if (typeof ResizeObserver === "undefined") {
      return () => {
        container?.style.removeProperty("--sticky-footer-h");
        root.style.removeProperty("--sticky-footer-h");
      };
    }

    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => {
      observer.disconnect();
      container?.style.removeProperty("--sticky-footer-h");
      root.style.removeProperty("--sticky-footer-h");
    };
  }, []);

  function clearActivePanel(panel: PracticeMorePanel | null) {
    if (panel === "note") onToggleNote?.();
    else if (panel === "sources") onToggleSources?.();
    else if (panel === "report") onToggleReport?.();
  }

  function handleSheetClose() {
    setMenuOpen(false);
    returnFocusPanelRef.current = null;
    clearActivePanel(activePanel);
  }

  function openPanel(panel: PracticeMorePanel) {
    if (panel === "note") {
      if (notePanel) {
        setMenuOpen(false);
        if (!noteOpen) onToggleNote?.();
      } else {
        runAndClose(onToggleNote);
      }
      return;
    }
    if (panel === "sources") {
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
    returnFocusPanelRef.current = activePanel;
    setMenuOpen(true);
    clearActivePanel(activePanel);
  }

  function runAndClose(action?: () => void) {
    setMenuOpen(false);
    returnFocusPanelRef.current = null;
    clearActivePanel(activePanel);
    action?.();
  }

  const sheetTitle = activePanel ? SUBVIEW_TITLES[activePanel] : "More options";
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
          <p
            className="ui-small student-muted"
            role="status"
            aria-live="polite"
          >
            {statusNote}
          </p>
        ) : null}

        {showMetaRow ? (
          <div className="q2-sticky__meta">
            <span className="q2-sticky__due">
              {dueText ? (
                <>
                  <Clock
                    size={15}
                    strokeWidth={1.7}
                    aria-hidden="true"
                    className="q2-sticky__due-icon"
                  />
                  <span className="q2-sticky__due-text">
                    Review again {dueText}
                  </span>
                </>
              ) : null}
            </span>
            <span className="q2-sticky__actions">
              {showUndo ? (
                <button
                  type="button"
                  className="q2-sticky__link"
                  disabled={Boolean(actionBusy)}
                  aria-keyshortcuts={
                    showShortcuts ? shortcuts.undo?.aria : undefined
                  }
                  onClick={onUndo}
                >
                  <RotateCcw size={15} strokeWidth={1.7} aria-hidden="true" />
                  <span>{actionBusy === "undo" ? "Undoing…" : "Undo"}</span>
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
                  className="q2-sticky__more"
                  aria-label="More options"
                  aria-haspopup="dialog"
                  aria-expanded={sheetOpen}
                  onClick={() => setMenuOpen(true)}
                >
                  <MoreHorizontal
                    size={16}
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                  <span>More</span>
                </button>
              ) : null}
            </span>
          </div>
        ) : null}

        <Button
          size="lg"
          className="student-cta q2-sticky__btn"
          disabled={primaryDisabled}
          loading={primaryLoading}
          onClick={onPrimary}
          aria-keyshortcuts={primaryShortcut.aria}
        >
          {primaryLabel}
          <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">
            {primaryShortcut.label}
          </kbd>
        </Button>
      </div>

      {hasMoreActions ? (
        <Sheet
          open={sheetOpen}
          onClose={handleSheetClose}
          title={sheetTitle}
          leading={sheetLeading}
          className="q2-more-sheet"
          fallbackFocusSelector={MORE_SHEET_FALLBACK_FOCUS}
        >
          {activePanel ? (
            <div ref={subviewBodyRef} className="q2-more-sheet__subview">
              {activePanel === "note"
                ? notePanel
                : activePanel === "sources"
                  ? sourcesPanel
                  : reportPanel}
            </div>
          ) : (
            <div className="q2-more-sheet__sections">
              {hasCardInfo ? (
                <section
                  className="q2-more-sheet__group"
                  aria-labelledby="q2-more-info-heading"
                >
                  <h3
                    id="q2-more-info-heading"
                    className="q2-more-sheet__heading"
                  >
                    Card info
                  </h3>
                  <div className="q2-more-sheet__list">
                    {showNote ? (
                      <button
                        ref={noteRowRef}
                        type="button"
                        className="q2-more-sheet__row"
                        aria-expanded={notePanel ? undefined : noteOpen}
                        onClick={() => openPanel("note")}
                      >
                        <span className="q2-more-sheet__row-main">
                          <StickyNote
                            size={16}
                            strokeWidth={1.7}
                            aria-hidden="true"
                          />
                          <span>{hasNote ? "Edit note" : "Add note"}</span>
                        </span>
                      </button>
                    ) : null}
                    {showSources ? (
                      <button
                        ref={sourcesRowRef}
                        type="button"
                        className="q2-more-sheet__row"
                        aria-expanded={sourcesPanel ? undefined : sourcesOpen}
                        onClick={() => openPanel("sources")}
                      >
                        <span className="q2-more-sheet__row-main">
                          <BookOpen
                            size={16}
                            strokeWidth={1.7}
                            aria-hidden="true"
                          />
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
                        onClick={() => openPanel("report")}
                      >
                        <span className="q2-more-sheet__row-main">
                          <Flag
                            size={16}
                            strokeWidth={1.7}
                            aria-hidden="true"
                          />
                          <span>Report</span>
                        </span>
                      </button>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {hasQueueActions ? (
                <section
                  className="q2-more-sheet__group"
                  aria-labelledby="q2-more-queue-heading"
                >
                  <h3
                    id="q2-more-queue-heading"
                    className="q2-more-sheet__heading"
                  >
                    Queue actions
                  </h3>
                  <div className="q2-more-sheet__list">
                    {showBury ? (
                      <button
                        type="button"
                        className="q2-more-sheet__row q2-more-sheet__row--caution"
                        disabled={Boolean(actionBusy)}
                        aria-keyshortcuts={
                          showShortcuts ? shortcuts.bury?.aria : undefined
                        }
                        onClick={() => runAndClose(onBury)}
                      >
                        <span className="q2-more-sheet__row-main">
                          <EyeOff
                            size={16}
                            strokeWidth={1.7}
                            aria-hidden="true"
                          />
                          <span>
                            {actionBusy === "bury" ? "Skipping…" : "Skip today"}
                          </span>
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
                        aria-keyshortcuts={
                          showShortcuts ? shortcuts.suspend?.aria : undefined
                        }
                        onClick={() => runAndClose(onSuspend)}
                      >
                        <span className="q2-more-sheet__row-main">
                          <PauseCircle
                            size={16}
                            strokeWidth={1.7}
                            aria-hidden="true"
                          />
                          <span>
                            {actionBusy === "suspend"
                              ? "Pausing…"
                              : "Pause card"}
                          </span>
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
