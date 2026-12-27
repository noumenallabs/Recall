'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';

export const MAX_QUESTION_NOTE_LENGTH = 1000;

/**
 * Inline plain-text personal note editor (up to 1,000 characters) shared across
 * practice reveal, post-mock review cards, and the Saved tab in BankHub.
 */
export function QuestionNoteEditor({
  note,
  busy = false,
  error = null,
  onSave,
  onClose,
  autoFocus = false,
  label = 'Your note',
}: {
  note: string | null;
  busy?: boolean;
  error?: string | null;
  onSave: (nextNote: string) => Promise<boolean> | boolean;
  onClose?: () => void;
  autoFocus?: boolean;
  label?: string;
}) {
  const textareaId = useId();
  const counterId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [draft, setDraft] = useState(note ?? '');
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setDraft(note ?? '');
  }, [note]);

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
    const ok = await onSave(trimmed);
    if (ok) {
      const msg = trimmed ? 'Note saved.' : 'Note cleared.';
      setStatus(msg);
      announcePolite(msg);
    } else if (error) {
      announceAssertive(error);
    }
  }

  async function handleClear() {
    if (busy) return;
    setDraft('');
    setStatus(null);
    if (hasSavedNote) {
      const ok = await onSave('');
      if (ok) {
        setStatus('Note cleared.');
        announcePolite('Note cleared.');
      }
    }
  }

  return (
    <section className="mp-note-panel" aria-label="Personal note">
      <div className="mp-note-panel__head">
        <label className="mp-note-panel__label" htmlFor={textareaId}>
          {label}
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
          if (status) setStatus(null);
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
            disabled={!isDirty && (hasSavedNote || trimmed.length === 0)}
            onClick={() => void handleSave()}
          >
            Save note
          </Button>
          {onClose ? (
            <Button type="button" variant="ghost" size="md" disabled={busy} onClick={onClose}>
              Done
            </Button>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="md"
          disabled={busy || (draft.length === 0 && !hasSavedNote)}
          onClick={() => void handleClear()}
        >
          Clear
        </Button>
      </div>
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
  onEdit,
}: {
  note: string;
  onEdit?: () => void;
}) {
  return (
    <section className="mp-note-preview" aria-label="Personal note">
      <div className="mp-note-preview__head">
        <span className="mp-note-panel__label">Your note</span>
        {onEdit ? (
          <button type="button" className="mp-note-preview__edit" onClick={onEdit}>
            Edit note
          </button>
        ) : null}
      </div>
      <p className="mp-note-preview__text">{note}</p>
    </section>
  );
}
