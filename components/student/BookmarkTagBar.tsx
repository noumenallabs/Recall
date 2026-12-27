"use client";
import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Check, Plus, X } from "lucide-react";
import {
  MAX_BOOKMARK_TAG_LENGTH,
  MAX_CUSTOM_BOOKMARK_TAGS,
  PRESET_BOOKMARK_TAGS,
  validateBookmarkTagLabel,
  type BookmarkTag,
} from "../../lib/bookmark-tags";
import { Button } from "../ui/Button";
import { useAnnouncer } from "../ui/LiveRegion";

export type BookmarkTagBarProps = {
  /** Currently attached tag keys for this saved item. */
  assignedTags: readonly string[];
  /** All available tags (presets + custom). Falls back to presets while loading. */
  availableTags: readonly BookmarkTag[];
  /** Optional map of tag keys currently saving. */
  busyTags?: Readonly<Record<string, boolean>>;
  /** Optional error message from the parent action. */
  error?: string | null;
  /** Compact variant used inside Saved tab cards. */
  compact?: boolean;
  /** Accessible label for the tag group. */
  ariaLabel?: string;
  /** Resolves false when the change was not saved; the parent then passes `error`. */
  onToggleTag: (tagKey: string) => Promise<boolean>;
  onCreateTag?: (
    label: string,
  ) => Promise<{ ok: true; tag: BookmarkTag } | { ok: false; message: string }>;
  onClose?: () => void;
};

/**
 * Compact inline revision-label & custom-tag picker for a saved question.
 * Preserves one-click bookmarking by appearing only after a question is saved.
 */
export function BookmarkTagBar({
  assignedTags,
  availableTags,
  busyTags,
  error,
  compact = false,
  ariaLabel = "Revision labels and tags",
  onToggleTag,
  onCreateTag,
  onClose,
}: BookmarkTagBarProps) {
  const { announcePolite } = useAnnouncer();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const tags = useMemo<readonly BookmarkTag[]>(() => {
    if (availableTags.length > 0) return availableTags;
    return PRESET_BOOKMARK_TAGS.map((p) => ({
      key: p.key,
      label: p.label,
      isPreset: true,
      count: 0,
    }));
  }, [availableTags]);

  const customCount = useMemo(
    () => tags.filter((t) => !t.isPreset).length,
    [tags],
  );
  const atLimit = customCount >= MAX_CUSTOM_BOOKMARK_TAGS;
  const assignedSet = useMemo(() => new Set(assignedTags), [assignedTags]);

  function openAdd() {
    setLocalError(null);
    setAdding(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function closeAdd() {
    setAdding(false);
    setDraft("");
    setLocalError(null);
  }

  async function handleToggle(tag: BookmarkTag) {
    if (busyTags?.[tag.key]) return;
    setLocalError(null);
    const willAttach = !assignedSet.has(tag.key);
    if (!(await onToggleTag(tag.key))) return;
    announcePolite(
      willAttach ? `Added ${tag.label} tag.` : `Removed ${tag.label} tag.`,
    );
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!onCreateTag || creating) return;
    const checked = validateBookmarkTagLabel(draft);
    if (!checked.ok) {
      setLocalError(checked.message);
      return;
    }
    setCreating(true);
    setLocalError(null);
    const res = await onCreateTag(checked.label);
    setCreating(false);
    if (!res.ok) {
      setLocalError(res.message);
      return;
    }
    announcePolite(`Created and added ${res.tag.label} tag.`);
    setDraft("");
    setAdding(false);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      closeAdd();
    }
  }

  const displayError = localError || error || null;

  return (
    <div
      className={compact ? "mp-tag-bar mp-tag-bar--compact" : "mp-tag-bar"}
      role="group"
      aria-label={ariaLabel}
    >
      <div className="mp-tag-bar__head">
        <span className="mp-tag-bar__label">
          {compact ? "Edit tags" : "Tag this bookmark"}
        </span>
        {onClose ? (
          <button
            type="button"
            className="mp-tag-bar__close"
            onClick={onClose}
            aria-label="Done editing tags"
          >
            <X size={14} aria-hidden="true" focusable="false" />
          </button>
        ) : null}
      </div>

      <div className="mp-tag-bar__chips">
        {tags.map((tag) => {
          const active = assignedSet.has(tag.key);
          const busy = Boolean(busyTags?.[tag.key]);
          return (
            <button
              key={tag.key}
              type="button"
              className={
                active
                  ? "mp-tag-chip mp-tag-chip--on"
                  : tag.isPreset
                    ? "mp-tag-chip"
                    : "mp-tag-chip mp-tag-chip--custom"
              }
              aria-pressed={active}
              disabled={busy}
              onClick={() => void handleToggle(tag)}
            >
              {active ? (
                <Check size={12} aria-hidden="true" focusable="false" />
              ) : null}
              <span>{tag.label}</span>
            </button>
          );
        })}

        {onCreateTag && !adding ? (
          <button
            type="button"
            className="mp-tag-chip mp-tag-chip--new"
            disabled={atLimit}
            title={
              atLimit
                ? `Maximum of ${MAX_CUSTOM_BOOKMARK_TAGS} custom tags reached`
                : undefined
            }
            onClick={openAdd}
          >
            <Plus size={12} aria-hidden="true" focusable="false" />
            <span>
              {atLimit
                ? `${MAX_CUSTOM_BOOKMARK_TAGS}/${MAX_CUSTOM_BOOKMARK_TAGS} tags`
                : "New tag"}
            </span>
          </button>
        ) : null}
      </div>

      {onCreateTag && adding ? (
        <form
          className="mp-tag-bar__form"
          onSubmit={(e) => void handleCreateSubmit(e)}
        >
          <input
            ref={inputRef}
            type="text"
            className="mp-tag-bar__input"
            value={draft}
            maxLength={MAX_BOOKMARK_TAG_LENGTH}
            placeholder="e.g. Pharma drugs"
            aria-label="New custom tag name"
            disabled={creating}
            onChange={(e) => {
              setDraft(e.target.value);
              if (localError) setLocalError(null);
            }}
            onKeyDown={handleKeyDown}
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            loading={creating}
            disabled={!draft.trim()}
          >
            Add
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={creating}
            onClick={closeAdd}
          >
            Cancel
          </Button>
        </form>
      ) : null}

      {displayError ? (
        <p className="mp-tag-bar__error" role="alert">
          {displayError}
        </p>
      ) : null}
    </div>
  );
}
