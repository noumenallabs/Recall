'use client';
import {useMemo, useState, type FormEvent} from 'react';
import {Plus} from 'lucide-react';
import {
  MAX_BOOKMARK_TAG_LENGTH,
  MAX_CUSTOM_BOOKMARK_TAGS,
  PRESET_BOOKMARK_TAGS,
  validateBookmarkTagLabel,
  type BookmarkTag,
} from '../../lib/bookmark-tags';
import {Button} from '../ui/Button';
import {useFieldIds} from '../ui/Field';
import {Sheet} from '../ui/Sheet';
import {useAnnouncer} from '../ui/LiveRegion';

export type ManageTagsSheetProps = {
  open: boolean;
  onClose: () => void;
  tags: readonly BookmarkTag[];
  maxCustomTags?: number;
  onCreateTag: (label: string) => Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}>;
  onRenameTag: (tagId: string, label: string) => Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}>;
  onDeleteTag: (tagId: string) => Promise<{ok: true} | {ok: false; message: string}>;
};

/**
 * Sheet for creating, renaming, and deleting custom bookmark tags while viewing built-in revision labels.
 */
export function ManageTagsSheet({
  open,
  onClose,
  tags,
  maxCustomTags = MAX_CUSTOM_BOOKMARK_TAGS,
  onCreateTag,
  onRenameTag,
  onDeleteTag,
}: ManageTagsSheetProps) {
  const {announcePolite} = useAnnouncer();
  const [newLabel, setNewLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{source: 'create' | 'rename' | 'delete'; message: string} | null>(null);
  const createError = error?.source === 'create' ? error.message : null;
  const renameError = error?.source === 'rename' ? error.message : null;
  const createFieldIds = useFieldIds(undefined, undefined, createError);
  const renameFieldIds = useFieldIds(undefined, undefined, renameError);
  const alertErrorId =
    error?.source === 'create'
      ? createFieldIds.errorId
      : error?.source === 'rename'
        ? renameFieldIds.errorId
        : undefined;

  const presetTags = useMemo(() => {
    const byKey = new Map(tags.filter((t) => t.isPreset).map((t) => [t.key, t]));
    return PRESET_BOOKMARK_TAGS.map((p) => byKey.get(p.key) ?? {key: p.key, label: p.label, isPreset: true, count: 0});
  }, [tags]);

  const customTags = useMemo(() => tags.filter((t) => !t.isPreset), [tags]);
  const atLimit = customTags.length >= maxCustomTags;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (creating || atLimit) return;
    const checked = validateBookmarkTagLabel(newLabel);
    if (!checked.ok) {
      setError({source: 'create', message: checked.message});
      return;
    }
    setCreating(true);
    setError(null);
    const res = await onCreateTag(checked.label);
    setCreating(false);
    if (!res.ok) {
      setError({source: 'create', message: res.message});
      return;
    }
    setNewLabel('');
    announcePolite(`Created tag ${res.tag.label}.`);
  }

  function startRename(tag: BookmarkTag) {
    setError(null);
    setConfirmDeleteId(null);
    setEditingId(tag.key);
    setEditLabel(tag.label);
  }

  async function handleRenameSubmit(e: FormEvent, tag: BookmarkTag) {
    e.preventDefault();
    if (busyId) return;
    const checked = validateBookmarkTagLabel(editLabel);
    if (!checked.ok) {
      setError({source: 'rename', message: checked.message});
      return;
    }
    if (checked.label === tag.label) {
      setEditingId(null);
      return;
    }
    setBusyId(tag.key);
    setError(null);
    const res = await onRenameTag(tag.key, checked.label);
    setBusyId(null);
    if (!res.ok) {
      setError({source: 'rename', message: res.message});
      return;
    }
    setEditingId(null);
    announcePolite(`Renamed tag to ${res.tag.label}.`);
  }

  async function handleDelete(tag: BookmarkTag) {
    if (busyId) return;
    setBusyId(tag.key);
    setError(null);
    const res = await onDeleteTag(tag.key);
    setBusyId(null);
    if (!res.ok) {
      setError({source: 'delete', message: res.message});
      return;
    }
    setConfirmDeleteId(null);
    announcePolite(`Deleted tag ${tag.label}. Saved questions remain bookmarked.`);
  }

  return (
    <Sheet open={open} onClose={onClose} title="Manage tags" className="rd-manage-tags-sheet">
      <div className="rd-manage-tags">
        <section className="rd-manage-tags__section" aria-label="Custom tags">
          <div className="rd-manage-tags__head">
            <h3 className="rd-manage-tags__title">Your custom tags</h3>
            <span className="rd-manage-tags__quota rd-num">
              {customTags.length} / {maxCustomTags}
            </span>
          </div>

          <form className="rd-manage-tags__create" onSubmit={(e) => void handleCreate(e)}>
            <input
              type="text"
              className="ui-input rd-manage-tags__input"
              value={newLabel}
              maxLength={MAX_BOOKMARK_TAG_LENGTH}
              placeholder={atLimit ? 'Custom tag limit reached' : 'New tag name (max 32 chars)'}
              aria-label="New custom tag name"
              aria-invalid={createFieldIds.invalid || undefined}
              aria-describedby={createFieldIds.describedBy}
              disabled={creating || atLimit}
              onChange={(e) => {
                setNewLabel(e.target.value);
                if (error) setError(null);
              }}
            />
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={creating}
              disabled={atLimit || !newLabel.trim()}
            >
              <Plus size={14} aria-hidden="true" focusable="false" />
              Create
            </Button>
          </form>

          {error ? (
            <p id={alertErrorId} className="rd-manage-tags__error" role="alert">
              {error.message}
            </p>
          ) : null}

          {customTags.length === 0 ? (
            <p className="rd-manage-tags__empty">
              No custom tags yet. Create up to {maxCustomTags} short labels for your own revision lists.
            </p>
          ) : (
            <ul className="rd-manage-tags__list">
              {customTags.map((tag) => {
                const isEditing = editingId === tag.key;
                const isConfirming = confirmDeleteId === tag.key;
                const busy = busyId === tag.key;
                const trimmedLabel = (tag.label ?? '').trim();
                const renameAriaLabel = trimmedLabel ? `Rename ${trimmedLabel}` : 'Rename';
                const deleteAriaLabel = trimmedLabel ? `Delete ${trimmedLabel}` : 'Delete';
                return (
                  <li key={tag.key} className="rd-manage-tags__row">
                    {isEditing ? (
                      <form
                        className="rd-manage-tags__edit-form"
                        onSubmit={(e) => void handleRenameSubmit(e, tag)}
                      >
                        <input
                          type="text"
                          className="ui-input rd-manage-tags__input"
                          value={editLabel}
                          maxLength={MAX_BOOKMARK_TAG_LENGTH}
                          aria-label={`Rename ${tag.label}`}
                          aria-invalid={renameFieldIds.invalid || undefined}
                          aria-describedby={renameFieldIds.describedBy}
                          disabled={busy}
                          onChange={(e) => {
                            setEditLabel(e.target.value);
                            if (error) setError(null);
                          }}
                        />
                        <Button type="submit" variant="primary" size="md" loading={busy} disabled={!editLabel.trim()}>
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="md"
                          disabled={busy}
                          onClick={() => {
                            setEditingId(null);
                            setError(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </form>
                    ) : isConfirming ? (
                      <div className="rd-manage-tags__confirm">
                        <span className="rd-manage-tags__confirm-text">
                          Delete &ldquo;{tag.label}&rdquo;? Bookmarks stay saved.
                        </span>
                        <div className="rd-manage-tags__actions">
                          <Button
                            type="button"
                            variant="danger-ghost"
                            size="md"
                            loading={busy}
                            aria-label={deleteAriaLabel}
                            onClick={() => void handleDelete(tag)}
                          >
                            Delete
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="md"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="rd-manage-tags__meta">
                          <span className="rd-manage-tags__name">{tag.label}</span>
                          <span className="rd-manage-tags__count rd-num">
                            {tag.count} {tag.count === 1 ? 'saved' : 'saved'}
                          </span>
                        </div>
                        <div className="rd-manage-tags__actions">
                          <Button
                            type="button"
                            variant="ghost"
                            size="md"
                            disabled={Boolean(busyId)}
                            aria-label={renameAriaLabel}
                            onClick={() => startRename(tag)}
                          >
                            Rename
                          </Button>
                          <Button
                            type="button"
                            variant="danger-ghost"
                            size="md"
                            disabled={Boolean(busyId)}
                            aria-label={deleteAriaLabel}
                            onClick={() => {
                              setEditingId(null);
                              setError(null);
                              setConfirmDeleteId(tag.key);
                            }}
                          >
                            Delete
                          </Button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rd-manage-tags__section" aria-label="Built-in revision labels">
          <div className="rd-manage-tags__head">
            <h3 className="rd-manage-tags__title">Built-in revision labels</h3>
          </div>
          <p className="rd-manage-tags__hint">
            Always available on every saved question. Built-in labels cannot be renamed or deleted.
          </p>
          <ul className="rd-manage-tags__list rd-manage-tags__list--presets">
            {presetTags.map((tag) => (
              <li key={tag.key} className="rd-manage-tags__row">
                <span className="rd-manage-tags__name">{tag.label}</span>
                <span className="rd-manage-tags__count rd-num">{tag.count} saved</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}
