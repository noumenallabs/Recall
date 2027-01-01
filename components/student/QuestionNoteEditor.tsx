'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';
import {appendNoteSnippet, MAX_QUESTION_NOTE_LENGTH} from '../../lib/question-tools';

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
  appliedAppendIdRef,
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
  appendRequest?: {id: number; text: string; mode?: 'append' | 'replace'; message?: string | null} | null;
  /** Owned by the parent, so a request made while the editor was closed still lands once when it opens. */
  appliedAppendIdRef?: {current: number};
}) {
  const contextLabel = itemLabel?.trim() || undefined;
  const textareaId = useId();
  const counterId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [draft, setDraft] = useState(initialDraft ?? note ?? '');
  const draftRef = useRef(draft);
  const shownNoteRef = useRef(note);
  const localAppendIdRef = useRef<number>(0);
  const lastAppendIdRef = appliedAppendIdRef ?? localAppendIdRef;
  const [status, setStatus] = useState<string | null>(externalStatus);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [failedAttempt, setFailedAttempt] = useState(0);
  const announcedAttemptRef = useRef(0);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    if (shownNoteRef.current === note) return;
    shownNoteRef.current = note;
    const next = note ?? '';
    draftRef.current = next;
    setDraft(next);
    setConfirmDiscard(false);
  }, [note]);

  useEffect(() => {
    if (externalStatus) setStatus(externalStatus);
  }, [externalStatus]);

  useEffect(() => {
    if (!appendRequest || appendRequest.id === lastAppendIdRef.current) return;
    lastAppendIdRef.current = appendRequest.id;
    const mode = appendRequest.mode ?? 'replace';

    if (mode === 'append') {
      const result = appendNoteSnippet(draftRef.current, appendRequest.text, MAX_QUESTION_NOTE_LENGTH);
      if (result.status === 'empty') return;
      if (result.status === 'full') {
        const msg = appendRequest.message ?? `Note is at the ${MAX_QUESTION_NOTE_LENGTH}-character limit.`;
        setStatus(msg);
        announcePolite(msg);
        textareaRef.current?.focus({preventScroll: true});
        return;
      }
      draftRef.current = result.nextNote;
      setDraft(result.nextNote);
      onDraftChange?.(result.nextNote);
      const msg =
        appendRequest.message ??
        (result.status === 'truncated'
          ? `Added to note draft (trimmed to ${MAX_QUESTION_NOTE_LENGTH} characters).`
          : 'Added to note draft.');
      setStatus(msg);
      announcePolite(msg);
      setConfirmDiscard(false);
      textareaRef.current?.focus({preventScroll: true});
      return;
    }

    draftRef.current = appendRequest.text;
    setDraft(appendRequest.text);
    onDraftChange?.(appendRequest.text);
    if (appendRequest.message) setStatus(appendRequest.message);
    setConfirmDiscard(false);
    textareaRef.current?.focus({preventScroll: true});
  }, [appendRequest, announcePolite, lastAppendIdRef, onDraftChange]);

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
      draftRef.current = '';
      setDraft('');
      onDraftChange?.(null);
      return;
    }
    const ok = await onSave('');
    if (ok) {
      onDraftChange?.(null);
      draftRef.current = '';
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
    const next = note ?? '';
    draftRef.current = next;
    setDraft(next);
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
          const next = event.target.value;
          draftRef.current = next;
          setDraft(next);
          onDraftChange?.(next);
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

export {QuestionNotePreview} from './QuestionNotePreview';
