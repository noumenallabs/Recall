'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';
import {MAX_QUESTION_NOTE_LENGTH} from '../../lib/question-tools';

export {MAX_QUESTION_NOTE_LENGTH};

/**
 * Inline plain-text personal note editor (up to 1,000 characters) shared across
 * practice reveal, post-mock review cards, and the Saved tab in BankHub.
 */
export function QuestionNoteEditor({
  note,
  busy = false,
  error = null,
  itemLabel,
  onSave,
  onClose,
  autoFocus = false,
  label = 'Your note',
  initialDraft = null,
  onDraftChange,
  externalStatus = null,
  appendRequest = null,
}: {
  note: string | null;
  busy?: boolean;
  error?: string | null;
  itemLabel?: string;
  onSave: (nextNote: string) => Promise<boolean> | boolean;
  onClose?: () => void;
  autoFocus?: boolean;
  label?: string;
  /** Unsaved text from an editor that was closed without saving. */
  initialDraft?: string | null;
  /** Reports unsaved text as it changes, and null once it is saved, cleared or discarded. */
  onDraftChange?: (draft: string | null) => void;
  /** Optional status notice supplied by parent (e.g. selection-to-note feedback). */
  externalStatus?: string | null;
  /** Incrementing request to replace/append draft text while the editor is already open. */
  appendRequest?: {id: number; text: string; message?: string | null} | null;
}) {
  const contextLabel = itemLabel?.trim() || undefined;
  const textareaId = useId();
  const counterId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [draft, setDraft] = useState(initialDraft ?? note ?? '');
  const shownNoteRef = useRef(note);
  const lastAppendIdRef = useRef<number>(appendRequest?.id ?? 0);
  const [status, setStatus] = useState<string | null>(externalStatus);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [failedAttempt, setFailedAttempt] = useState(0);
  const announcedAttemptRef = useRef(0);

  useEffect(() => {
    if (shownNoteRef.current === note) return;
    shownNoteRef.current = note;
    setDraft(note ?? '');
    setConfirmDiscard(false);
  }, [note]);

  useEffect(() => {
    if (externalStatus) setStatus(externalStatus);
  }, [externalStatus]);

  useEffect(() => {
    if (!appendRequest || appendRequest.id === lastAppendIdRef.current) return;
    lastAppendIdRef.current = appendRequest.id;
    setDraft(appendRequest.text);
    onDraftChange?.(appendRequest.text);
    if (appendRequest.message) setStatus(appendRequest.message);
    setConfirmDiscard(false);
    textareaRef.current?.focus({preventScroll: true});
  }, [appendRequest, onDraftChange]);

  useEffect(() => {
    if (failedAttempt > announcedAttemptRef.current && error) {
      announcedAttemptRef.current = failedAttempt;
      announceAssertive(error);
    }
  }, [failedAttempt, error, announceAssertive]);

  useEffect(() => {
    if (!autoFocus) return;
    textareaRef.current?.focus({preventScroll: true});
  }, [autoFocus]);

  const trimmed = draft.trim();
  const savedTrimmed = (note ?? '').trim();
  const isDirty = trimmed !== savedTrimmed;
  const hasSavedNote = savedTrimmed.length > 0;

  async function handleSave() {
    if (busy) return;
    setStatus(null);
    setConfirmDiscard(false);
    const ok = await onSave(trimmed);
    if (ok) {
      onDraftChange?.(null);
      const msg = trimmed ? 'Note saved.' : 'Note cleared.';
      setStatus(msg);
      announcePolite(msg);
      onClose?.();
    } else {
      setFailedAttempt((n) => n + 1);
    }
  }

  async function handleClear() {
    if (busy) return;
    setStatus(null);
    setConfirmDiscard(false);
    if (!hasSavedNote) {
      setDraft('');
      onDraftChange?.(null);
      return;
    }
    const ok = await onSave('');
    if (ok) {
      onDraftChange?.(null);
      setDraft('');
      setStatus('Note cleared.');
      announcePolite('Note cleared.');
    } else {
      setFailedAttempt((n) => n + 1);
    }
  }

  function handleCancel() {
    if (busy) return;
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose?.();
  }

  function handleKeepEditing() {
    setConfirmDiscard(false);
    textareaRef.current?.focus();
  }

  function handleDiscard() {
    setConfirmDiscard(false);
    setDraft(note ?? '');
    onDraftChange?.(null);
    setStatus(null);
    onClose?.();
  }

  return (
    <section
      className="mp-note-panel"
      aria-label={contextLabel ? `Personal note for ${contextLabel}` : 'Personal note'}
    >
      <div className="mp-note-panel__head">
        <label className="mp-note-panel__label" htmlFor={textareaId}>
          {label}{contextLabel ? <span className="sr-only"> for {contextLabel}</span> : null}
        </label>
        <span className="mp-note-panel__count ui-num" id={counterId}>
          {draft.length} / {MAX_QUESTION_NOTE_LENGTH}
        </span>
      </div>
      <textarea
        ref={textareaRef}
        id={textareaId}
        className="mp-note-panel__input"
        rows={3}
        maxLength={MAX_QUESTION_NOTE_LENGTH}
        aria-describedby={counterId}
        autoFocus={autoFocus}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          onDraftChange?.(event.target.value);
          if (status) setStatus(null);
          if (confirmDiscard) setConfirmDiscard(false);
        }}
        placeholder="Add a short mnemonic or rule to remember next time…"
        disabled={busy}
      />
      <div className="mp-note-panel__footer">
        <div className="mp-note-panel__primary-actions">
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={busy}
            disabled={!isDirty}
            aria-label={contextLabel ? `Save & close note for ${contextLabel}` : undefined}
            onClick={() => void handleSave()}
          >
            Save &amp; close
          </Button>
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={busy}
              aria-label={contextLabel ? `Cancel note for ${contextLabel}` : undefined}
              onClick={handleCancel}
            >
              Cancel
            </Button>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="md"
          disabled={busy || (draft.length === 0 && !hasSavedNote)}
          aria-label={contextLabel ? `Clear for ${contextLabel}` : undefined}
          onClick={() => void handleClear()}
        >
          Clear
        </Button>
      </div>
      {confirmDiscard ? (
        <div className="mp-note-panel__guard" role="status" aria-live="polite">
          <span className="mp-note-panel__guard-text">Unsaved changes</span>
          <div className="mp-note-panel__guard-actions">
            <button
              type="button"
              className="mp-note-panel__guard-btn"
              disabled={busy}
              onClick={handleKeepEditing}
            >
              Keep editing
            </button>
            <button
              type="button"
              className="mp-note-panel__guard-btn mp-note-panel__guard-btn--danger"
              disabled={busy}
              onClick={handleDiscard}
            >
              Discard
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="mp-note-panel__error ui-small" role="alert">
          {error}
        </p>
      ) : status ? (
        <p className="mp-note-panel__status ui-small" role="status">
          {status}
        </p>
      ) : null}
    </section>
  );
}

/**
 * Compact inline display of an existing saved personal note shown automatically
 * below the rationale on practice reveal, post-mock review, and Saved tab rows.
 */
export function QuestionNotePreview({
  note,
  itemLabel,
  onEdit,
}: {
  note: string;
  itemLabel?: string;
  onEdit?: () => void;
}) {
  const contextLabel = itemLabel?.trim() || undefined;
  return (
    <section
      className="mp-note-preview"
      aria-label={contextLabel ? `Personal note for ${contextLabel}` : 'Personal note'}
    >
      <div className="mp-note-preview__head">
        <span className="mp-note-panel__label">Your note</span>
        {onEdit ? (
          <button
            type="button"
            className="mp-note-preview__edit"
            aria-label={contextLabel ? `Edit note for ${contextLabel}` : undefined}
            onClick={onEdit}
          >
            Edit note
          </button>
        ) : null}
      </div>
      <p className="mp-note-preview__text">{note}</p>
    </section>
  );
}
