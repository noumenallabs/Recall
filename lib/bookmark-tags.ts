// Pure types, constants, and helpers for preset revision labels and custom bookmark tags.

export const MAX_CUSTOM_BOOKMARK_TAGS = 20;
export const MAX_BOOKMARK_TAG_LENGTH = 32;
export const UNTAGGED_TAG_KEY = 'untagged';

export type PresetBookmarkTagKey =
  | 'preset:high_yield'
  | 'preset:revisit_before_exam'
  | 'preset:confusing'
  | 'preset:image_or_table';

export type PresetBookmarkTag = {
  readonly key: PresetBookmarkTagKey;
  readonly label: string;
};

export const PRESET_BOOKMARK_TAGS: readonly PresetBookmarkTag[] = [
  {key: 'preset:high_yield', label: 'High-yield'},
  {key: 'preset:revisit_before_exam', label: 'Revisit before exam'},
  {key: 'preset:confusing', label: 'Confusing'},
  {key: 'preset:image_or_table', label: 'Image or table'},
] as const;

export const PRESET_BOOKMARK_TAG_KEYS: ReadonlySet<string> = new Set(
  PRESET_BOOKMARK_TAGS.map((t) => t.key),
);

const RESERVED_LABELS = new Set([
  ...PRESET_BOOKMARK_TAGS.map((t) => t.label.toLowerCase()),
  'untagged',
  'all saved',
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BookmarkTag = {
  key: string;
  label: string;
  isPreset: boolean;
  count: number;
};

export type BookmarkTagSummary = {
  tags: BookmarkTag[];
  totalSaved: number;
  untaggedCount: number;
  customCount: number;
  maxCustomTags: number;
};

/** Preset labels with zero counts, shown until the learner's own tags load. */
export const EMPTY_BOOKMARK_TAG_SUMMARY: BookmarkTagSummary = {
  tags: PRESET_BOOKMARK_TAGS.map((p) => ({key: p.key, label: p.label, isPreset: true, count: 0})),
  totalSaved: 0,
  untaggedCount: 0,
  customCount: 0,
  maxCustomTags: MAX_CUSTOM_BOOKMARK_TAGS,
};

export function isPresetBookmarkTagKey(key: string): key is PresetBookmarkTagKey {
  return PRESET_BOOKMARK_TAG_KEYS.has(key);
}

/** True for any assignable tag key (preset key or custom tag UUID). */
export function isAssignableBookmarkTagKey(key: unknown): key is string {
  return typeof key === 'string' && (PRESET_BOOKMARK_TAG_KEYS.has(key) || UUID_RE.test(key));
}

/** True for any filterable tag key (assignable tag key or 'untagged'). */
export function isFilterBookmarkTagKey(key: unknown): key is string {
  return typeof key === 'string' && (key === UNTAGGED_TAG_KEY || isAssignableBookmarkTagKey(key));
}

export function normalizeBookmarkTagLabel(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function validateBookmarkTagLabel(raw: string): {ok: true; label: string} | {ok: false; message: string} {
  const label = normalizeBookmarkTagLabel(raw);
  if (!label) return {ok: false, message: 'Enter a tag name.'};
  if (label.length > MAX_BOOKMARK_TAG_LENGTH) {
    return {ok: false, message: `Keep tag names to ${MAX_BOOKMARK_TAG_LENGTH} characters or fewer.`};
  }
  if (RESERVED_LABELS.has(label.toLowerCase())) {
    return {ok: false, message: 'That name is already used by a built-in label.'};
  }
  return {ok: true, label};
}

export function sanitizeSavedTagFilter(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (!isFilterBookmarkTagKey(item)) continue;
    const normalized = item === UNTAGGED_TAG_KEY || isPresetBookmarkTagKey(item) ? item : item.toLowerCase();
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    out.push(normalized);
    if (out.length >= 25) break;
  }
  return out.length > 0 ? out : null;
}

export function parseSavedTagsParam(raw: string | string[] | null | undefined): string[] | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || !value.trim()) return null;
  return sanitizeSavedTagFilter(value.split(',').map((s) => s.trim()));
}

export function resolveBookmarkTagLabel(key: string, tags: ReadonlyArray<Pick<BookmarkTag, 'key' | 'label'>>): string {
  if (key === UNTAGGED_TAG_KEY) return 'Untagged';
  const match = tags.find((t) => t.key === key);
  if (match) return match.label;
  const preset = PRESET_BOOKMARK_TAGS.find((t) => t.key === key);
  return preset ? preset.label : key;
}

export function formatSavedPracticeLabel({
  selectedTags,
  tags,
  subject,
  count,
}: {
  selectedTags: readonly string[];
  tags: ReadonlyArray<Pick<BookmarkTag, 'key' | 'label'>>;
  subject: string;
  count: number | null;
}): string {
  const countSuffix = count !== null ? ` (${count.toLocaleString('en-IN')})` : '';
  const inSubj = subject ? ` in ${subject}` : '';
  if (selectedTags.length === 0) {
    return subject ? `Practise saved in ${subject}${countSuffix}` : `Practise saved${countSuffix}`;
  }
  if (selectedTags.length === 1) {
    const only = selectedTags[0];
    if (only === UNTAGGED_TAG_KEY) {
      return `Practise untagged${inSubj}${countSuffix}`;
    }
    const label = resolveBookmarkTagLabel(only, tags);
    return `Practise ${label}${inSubj}${countSuffix}`;
  }
  return `Practise tagged${inSubj}${countSuffix}`;
}
