'use client';

import {useEffect, useState, type ReactNode, type Ref, type RefObject} from 'react';
import Link from 'next/link';
import {Clock, EyeOff, Flag, PauseCircle, RotateCcw, StickyNote} from 'lucide-react';
import {Button, LinkButton, useAnnouncer} from '../ui';
import type {Confidence, ConfidencePreview} from '../ui';
import type {ContrastCard, Graded} from '../../lib/traps';
import type {SessionMode} from '../svg/ExamPrimitives';
import {MissReasonGlyph} from '../svg/ExamPrimitives';
import {formatReviewDue, getSubmitButtonLabel} from '../../lib/practice-session';
import {todayLocal} from './format';
import {FocusHeader} from './FocusHeader';
import {QuestionView} from './QuestionView';
import {useShortcutsEnabled} from './usePracticeSession';
import type {StudentActions} from './actions';

const REASONS = [
  {value: 'didnt_know', label: 'Didn’t know'},
  {value: 'mixed_up', label: 'Mixed it up'},
  {value: 'misread', label: 'Misread'},
  {value: 'trap', label: 'Fell for a trap'},
] as const;

/** After a wrong answer: 2x2 grid of one-tap reason chips. */
export function MissPicker({
  itemId,
  conceptId,
  act,
}: {
  itemId: string;
  conceptId?: string;
  act: StudentActions;
  confidence?: Confidence | null;
}) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [contrast, setContrast] = useState<ContrastCard | null>(null);

  // A second miss on either look-alike concept within 30 days offers the card without a tag.
  useEffect(() => {
    if (!conceptId) return;
    let alive = true;
    void act.contrastCardAfterMissesAction(conceptId).then((c) => {
      if (alive && c.ok && c.data) setContrast((prev) => prev ?? c.data);
    });
    return () => {
      alive = false;
    };
  }, [act, conceptId]);

  async function pick(reason: (typeof REASONS)[number]['value']) {
    if (picked === reason) return;
    const before = picked;
    setPicked(reason);
    setNote(null);
    const r = await act.tagMissAction(itemId, reason);
    if (!r.ok) {
      const msg = `Not saved. ${r.message}`;
      setPicked(before);
      setNote(msg);
      announceAssertive(msg);
      return;
    }
    setNote('Noted.');
    announcePolite('Noted.');
    if (reason === 'mixed_up' && conceptId) {
      const c = await act.contrastCardForConceptAction(conceptId);
      if (c.ok && c.data) setContrast(c.data);
    }
  }

  return (
    <div className="q2-miss" role="group" aria-labelledby={`miss-${itemId}`}>
      <p id={`miss-${itemId}`} className="q2-miss__title">
        Why did you miss it? <span className="q2-miss__hint">One tap</span>
      </p>
      <div className="q2-miss__grid">
        {REASONS.map((r) => (
          <button
            key={r.value}
            type="button"
            className="q2-miss__chip"
            aria-pressed={picked === r.value}
            onClick={() => void pick(r.value)}
          >
            <MissReasonGlyph reason={r.value} size={16} />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      {note ? (
        <p className="q2-miss__note">
          {note}
        </p>
      ) : null}
      {contrast ? (
        <p className="ui-small">
          Compare look-alikes:{' '}
          <Link href={`/contrast/${contrast.cardId}`}>
            {contrast.titleA} vs {contrast.titleB}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

export type PracticeSessionShellProps = {
  questionRoot: RefObject<HTMLDivElement | null>;
  headerLabel: string;
  done: number;
  current?: number;
  total: number;
  exitHref?: string;
  mode: SessionMode;
  runStatus?: string;
  srHeading: string;

  /** Compact single-line context bar: subject, optional concept title, and provenance badge. */
  subject?: string | null;
  contextTitle?: string | null;
  provenance?: ReactNode;

  /** Question props */
  itemId: string;
  versionId: string;
  conceptId?: string;
  stem: string;
  options: string[];
  selected: number[];
  multiple: boolean;
  stemRef?: Ref<HTMLHeadingElement>;
  stemLabel: string;
  reviewBasis: 'ai' | 'clinician' | null;
  reviewedAt: string | null;
  askConfidence: boolean;
  confidence: Confidence | null;
  onSelect: (index: number) => void;
  onConfidence: (value: Confidence) => void;
  reveal: Graded | null;
  exam?: 'neetpg' | 'inicet';
  preview?: boolean;
  showShortcuts?: boolean;

  /** Shared hook state */
  act: StudentActions;
  intervalPreview: ConfidencePreview | null;
  saved: boolean;
  onToggleSave: () => void;
  saveBusy: boolean;
  queuedCount: number;
  queuedVersionChanged: number;
  sessionExpired: boolean;
  useGuestRenewal?: boolean;
  renewBusy?: boolean;
  renewError?: string | null;
  onRenewGuest?: () => void;
  syncSummary?: ReactNode;
  deferredLocal?: boolean;
  syncState: 'saved' | 'local' | null;
  flushing: boolean;
  onFlushQueued: () => void;
  sourcesOpen: boolean;
  reportOpen: boolean;
  noteOpen?: boolean;
  note?: string | null;
  noteBusy?: boolean;
  noteError?: string | null;
  onToggleSources: () => void;
  onToggleReport: () => void;
  onToggleNote?: () => void;
  onSaveNote?: (text: string) => Promise<boolean> | boolean;

  /** Mode-specific content rendered below QuestionView and above MissPicker. */
  afterQuestion?: ReactNode;

  /** Sticky footer controls */
  error: string | null;
  actionNotice?: string | null;
  canUndo?: boolean;
  canBury?: boolean;
  canSuspend?: boolean;
  actionBusy?: 'undo' | 'bury' | 'suspend' | null;
  onUndo?: () => void;
  onBury?: () => void;
  onSuspend?: () => void;
  skippable: boolean;
  skippableActions?: ReactNode;
  busy: boolean;
  onCheck: () => void;
  onNext: () => void;
  nextLabel: string;
  checkLabel?: string;
};

export function PracticeSessionShell({
  questionRoot,
  headerLabel,
  done,
  current,
  total,
  exitHref,
  mode,
  runStatus,
  srHeading,
  subject,
  contextTitle,
  provenance,
  itemId,
  versionId,
  conceptId,
  stem,
  options,
  selected,
  multiple,
  stemRef,
  stemLabel,
  reviewBasis,
  reviewedAt,
  askConfidence,
  confidence,
  onSelect,
  onConfidence,
  reveal,
  exam = 'neetpg',
  preview = false,
  showShortcuts,
  act,
  intervalPreview,
  saved,
  onToggleSave,
  saveBusy,
  queuedCount,
  queuedVersionChanged,
  sessionExpired,
  useGuestRenewal = false,
  renewBusy = false,
  renewError = null,
  onRenewGuest,
  syncSummary,
  deferredLocal = false,
  syncState,
  flushing,
  onFlushQueued,
  sourcesOpen,
  reportOpen,
  noteOpen = false,
  note = null,
  noteBusy = false,
  noteError = null,
  onToggleSources,
  onToggleReport,
  onToggleNote,
  onSaveNote,
  afterQuestion,
  error,
  actionNotice,
  canUndo = false,
  canBury = false,
  canSuspend = false,
  actionBusy = null,
  onUndo,
  onBury,
  onSuspend,
  skippable,
  skippableActions,
  busy,
  onCheck,
  onNext,
  nextLabel,
  checkLabel = 'Check answer',
}: PracticeSessionShellProps) {
  const [shortcutsEnabled] = useShortcutsEnabled();
  const effectiveShowShortcuts = showShortcuts ?? shortcutsEnabled;
  const dueText = formatReviewDue(reveal?.dueOn, typeof window !== 'undefined' ? todayLocal() : null);
  const canSubmit = !skippable && selected.length > 0 && (!askConfidence || confidence !== null);
  const submitLabel = getSubmitButtonLabel({
    selectedCount: selected.length,
    askConfidence,
    confidence,
    checkLabel,
  });

  return (
    <>
      <div className="student-stack focus-session q2-session" ref={questionRoot}>
        <FocusHeader
          label={headerLabel}
          done={done}
          current={current}
          total={total}
          exitHref={exitHref}
          mode={mode}
          runStatus={runStatus}
        />
        <h1 className="sr-only">{srHeading}</h1>

        {queuedCount > 0 ? (
          <div className="mp-offline-banner" role="status" aria-live="polite">
            <div className="mp-offline-banner__row">
              <p className="ui-small">
                <strong>
                  {queuedCount} {queuedCount === 1 ? 'answer is' : 'answers are'} queued locally.
                </strong>{' '}
                Kept on this device for 7 days until synced.
              </p>
              {sessionExpired ? (
                useGuestRenewal && onRenewGuest ? (
                  <Button variant="primary" size="md" loading={renewBusy} onClick={onRenewGuest}>
                    Renew guest session &amp; save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </Button>
                ) : (
                  <LinkButton href="/sign-in" variant="secondary" size="md">
                    Sign in and save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
                  </LinkButton>
                )
              ) : (
                <Button variant="secondary" size="md" loading={flushing} onClick={onFlushQueued}>
                  Save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'} now
                </Button>
              )}
            </div>
            {renewError ? (
              <p className="student-error" role="alert">
                {renewError}
              </p>
            ) : null}
          </div>
        ) : null}

        {syncSummary ? (
          syncSummary
        ) : queuedVersionChanged > 0 ? (
          <p className="student-notice" role="status">
            {queuedVersionChanged}{' '}
            {queuedVersionChanged === 1 ? 'question changed; answer it again.' : 'questions changed; answer them again.'}
          </p>
        ) : null}

        {subject || contextTitle || provenance ? (
          <div className="q2-meta-row">
            {subject || contextTitle ? (
              <span className="q2-meta-row__subject">
                {subject}
                {subject && contextTitle ? <span className="q2-meta-row__sep" aria-hidden="true"> · </span> : null}
                {contextTitle}
              </span>
            ) : null}
            {provenance}
          </div>
        ) : null}

        <QuestionView
          stem={stem}
          options={options}
          selected={selected}
          multiple={multiple}
          stemRef={stemRef}
          stemLabel={stemLabel}
          reviewBasis={reviewBasis}
          reviewedAt={reviewedAt}
          itemId={preview ? undefined : itemId}
          versionId={preview ? undefined : versionId}
          onSelect={onSelect}
          askConfidence={askConfidence}
          confidence={confidence}
          onConfidence={onConfidence}
          intervalPreview={intervalPreview}
          showShortcuts={effectiveShowShortcuts}
          exam={exam}
          saved={saved}
          onToggleSave={onToggleSave}
          saveBusy={saveBusy}
          syncState={syncState}
          reveal={reveal}
          externalMetaControls
          sourcesOpen={sourcesOpen}
          reportOpen={reportOpen}
          noteOpen={noteOpen}
          note={note}
          noteBusy={noteBusy}
          noteError={noteError}
          onToggleNote={onToggleNote}
          onSaveNote={onSaveNote}
        />

        {afterQuestion}

        {reveal && !reveal.correct ? (
          <MissPicker
            key={itemId}
            itemId={itemId}
            conceptId={reveal.conceptId ?? conceptId}
            act={act}
            confidence={confidence}
          />
        ) : null}
      </div>

      <div className="student-sticky q2-sticky">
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
        {skippable && !reveal ? skippableActions : null}

        {deferredLocal && !reveal ? (
          <>
            <p className="ui-small student-muted" role="status" aria-live="polite">
              Saved on this device · Grading pending until you reconnect.
            </p>
            <Button size="lg" className="student-cta q2-sticky__btn" onClick={onNext} aria-keyshortcuts="Enter">
              {nextLabel}
              <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">
                Enter
              </kbd>
            </Button>
          </>
        ) : reveal ? (
          <>
            <div className="q2-sticky__meta">
              <span className="q2-sticky__due">
                {dueText ? (
                  <>
                    <Clock size={15} strokeWidth={1.7} aria-hidden="true" />
                    <span>Review again {dueText}</span>
                  </>
                ) : null}
              </span>
              <span className="q2-sticky__actions">
                {canUndo && onUndo ? (
                  <button
                    type="button"
                    className="q2-sticky__link"
                    disabled={Boolean(actionBusy)}
                    aria-keyshortcuts="z"
                    onClick={onUndo}
                  >
                    <RotateCcw size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>{actionBusy === 'undo' ? 'Undoing…' : 'Undo'}</span>
                    <kbd className="mp-kbd" aria-hidden="true">Z</kbd>
                  </button>
                ) : null}
                {canBury && onBury ? (
                  <button
                    type="button"
                    className="q2-sticky__link"
                    disabled={Boolean(actionBusy)}
                    aria-keyshortcuts="b"
                    onClick={onBury}
                  >
                    <EyeOff size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>{actionBusy === 'bury' ? 'Burying…' : 'Bury'}</span>
                    <kbd className="mp-kbd" aria-hidden="true">B</kbd>
                  </button>
                ) : null}
                {canSuspend && onSuspend ? (
                  <button
                    type="button"
                    className="q2-sticky__link"
                    disabled={Boolean(actionBusy)}
                    aria-keyshortcuts="Shift+S"
                    onClick={onSuspend}
                  >
                    <PauseCircle size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>{actionBusy === 'suspend' ? 'Suspending…' : 'Suspend'}</span>
                  </button>
                ) : null}
                {onToggleNote ? (
                  <button
                    type="button"
                    className="q2-sticky__link"
                    aria-expanded={noteOpen}
                    onClick={onToggleNote}
                  >
                    <StickyNote size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>Note</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="q2-sticky__link"
                  aria-expanded={sourcesOpen}
                  onClick={onToggleSources}
                >
                  Sources
                </button>
                {!preview ? (
                  <button
                    type="button"
                    className="q2-sticky__link"
                    aria-expanded={reportOpen}
                    onClick={onToggleReport}
                  >
                    <Flag size={14} strokeWidth={1.7} aria-hidden="true" />
                    <span>Report</span>
                  </button>
                ) : null}
              </span>
            </div>
            <Button
              size="lg"
              className="student-cta q2-sticky__btn"
              loading={busy}
              onClick={onNext}
              aria-keyshortcuts="Enter"
            >
              {nextLabel}
              <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">
                Enter
              </kbd>
            </Button>
          </>
        ) : (
          <>
            {(canBury && onBury) || (canSuspend && onSuspend) ? (
              <div className="q2-sticky__meta">
                <span className="q2-sticky__due" />
                <span className="q2-sticky__actions">
                  {canBury && onBury ? (
                    <button
                      type="button"
                      className="q2-sticky__link"
                      disabled={Boolean(actionBusy)}
                      aria-keyshortcuts="Shift+B"
                      onClick={onBury}
                    >
                      <EyeOff size={14} strokeWidth={1.7} aria-hidden="true" />
                      <span>{actionBusy === 'bury' ? 'Burying…' : 'Bury'}</span>
                    </button>
                  ) : null}
                  {canSuspend && onSuspend ? (
                    <button
                      type="button"
                      className="q2-sticky__link"
                      disabled={Boolean(actionBusy)}
                      aria-keyshortcuts="Shift+S"
                      onClick={onSuspend}
                    >
                      <PauseCircle size={14} strokeWidth={1.7} aria-hidden="true" />
                      <span>{actionBusy === 'suspend' ? 'Suspending…' : 'Suspend'}</span>
                    </button>
                  ) : null}
                </span>
              </div>
            ) : null}
            <Button
              size="lg"
              className="student-cta q2-sticky__btn"
              disabled={!canSubmit}
              loading={busy}
              onClick={onCheck}
              aria-keyshortcuts="Enter"
            >
              {submitLabel}
              <kbd className="mp-kbd mp-kbd--btn" aria-hidden="true">
                Enter
              </kbd>
            </Button>
          </>
        )}
      </div>
    </>
  );
}

/** Shared completion / checkpoint summary layout across all practice modes. */
export function PracticeSessionSummary({
  headerLabel,
  exitHref,
  mode,
  mark,
  eyebrow,
  heading,
  children,
  actions,
}: {
  headerLabel: string;
  exitHref?: string;
  mode: SessionMode;
  mark?: ReactNode;
  eyebrow?: ReactNode;
  heading: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="student-stack focus-session">
      <FocusHeader label={headerLabel} exitHref={exitHref} mode={mode} />
      {mark}
      {eyebrow}
      <h1 className="student-h1">{heading}</h1>
      {children}
      {actions ? <div className="student-cta-group">{actions}</div> : null}
    </div>
  );
}
