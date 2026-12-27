"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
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
  preview = false,
  primaryLabel,
  primaryDisabled = false,
  primaryLoading = false,
  onPrimary,
}: PracticeStickyFooterProps) {
  const footerRef = useRef<HTMLDivElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);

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

  useEffect(() => {
    setMoreOpen(false);
  }, [phase]);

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

  function runAndClose(action?: () => void) {
    setMoreOpen(false);
    action?.();
  }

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
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen(true)}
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
          open={moreOpen}
          onClose={() => setMoreOpen(false)}
          title="More options"
          className="q2-more-sheet"
        >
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
                      type="button"
                      className="q2-more-sheet__row"
                      aria-expanded={noteOpen}
                      onClick={() => runAndClose(onToggleNote)}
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
                      type="button"
                      className="q2-more-sheet__row"
                      aria-expanded={sourcesOpen}
                      onClick={() => runAndClose(onToggleSources)}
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
                      type="button"
                      className="q2-more-sheet__row"
                      aria-expanded={reportOpen}
                      onClick={() => runAndClose(onToggleReport)}
                    >
                      <span className="q2-more-sheet__row-main">
                        <Flag size={16} strokeWidth={1.7} aria-hidden="true" />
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
                          {actionBusy === "suspend" ? "Pausing…" : "Pause card"}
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
        </Sheet>
      ) : null}
    </>
  );
}
