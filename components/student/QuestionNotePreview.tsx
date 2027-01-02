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
            className="mp-note-preview__edit ui-print-hide"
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
