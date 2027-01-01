// Client-safe canonical subject definitions, MBBS subject-group presets,
// validation/normalization, and concise display formatting for persistent focus subjects.

export const FOCUS_SUBJECTS = [
  'Anatomy',
  'Physiology',
  'Biochemistry',
  'Pathology',
  'Microbiology',
  'Pharmacology',
  'Forensic Medicine',
  'Community Medicine',
  'ENT',
  'Ophthalmology',
  'Medicine',
  'Surgery',
  'Obstetrics & Gynaecology',
  'Pediatrics',
  'Orthopaedics',
  'Dermatology',
  'Psychiatry',
  'Anaesthesia',
  'Radiology',
] as const;

export type FocusSubject = (typeof FOCUS_SUBJECTS)[number];

export type SubjectGroupId = 'all' | 'preclinical' | 'paraclinical' | 'clinical';

export interface SubjectGroupPreset {
  id: SubjectGroupId;
  label: string;
  subjects: readonly FocusSubject[];
}

export const SUBJECT_GROUP_PRESETS: readonly SubjectGroupPreset[] = [
  {
    id: 'all',
    label: 'All 19',
    subjects: [],
  },
  {
    id: 'preclinical',
    label: 'Pre-clinical',
    subjects: ['Anatomy', 'Physiology', 'Biochemistry'],
  },
  {
    id: 'paraclinical',
    label: 'Para-clinical',
    subjects: ['Pathology', 'Microbiology', 'Pharmacology', 'Forensic Medicine', 'Community Medicine'],
  },
  {
    id: 'clinical',
    label: 'Clinical',
    subjects: [
      'ENT',
      'Ophthalmology',
      'Medicine',
      'Surgery',
      'Obstetrics & Gynaecology',
      'Pediatrics',
      'Orthopaedics',
      'Dermatology',
      'Psychiatry',
      'Anaesthesia',
      'Radiology',
    ],
  },
] as const;

const CANONICAL_SET: ReadonlySet<string> = new Set(FOCUS_SUBJECTS);
const ORDER_INDEX = new Map<string, number>(FOCUS_SUBJECTS.map((s, i) => [s, i]));

export function isCanonicalSubject(value: unknown): value is FocusSubject {
  return typeof value === 'string' && CANONICAL_SET.has(value);
}

/**
 * Validates and normalizes an input list of focus subjects.
 * - `null` or `[]` or all 19 canonical subjects -> `{ok: true, subjects: null}` (all 19 subjects).
 * - Otherwise returns deduplicated subjects in canonical order.
 * - Any non-array (except null) or unknown subject name returns `{ok: false, message}`.
 */
export function normalizeFocusSubjects(
  input: unknown,
): {ok: true; subjects: FocusSubject[] | null} | {ok: false; message: string} {
  if (input === null || input === undefined) {
    return {ok: true, subjects: null};
  }
  if (!Array.isArray(input)) {
    return {ok: false, message: 'Choose valid focus subjects.'};
  }
  const seen = new Set<FocusSubject>();
  for (const raw of input) {
    if (!isCanonicalSubject(raw)) {
      return {ok: false, message: 'Choose valid focus subjects.'};
    }
    seen.add(raw);
  }
  if (seen.size === 0 || seen.size === FOCUS_SUBJECTS.length) {
    return {ok: true, subjects: null};
  }
  const sorted = Array.from(seen).sort(
    (a, b) => (ORDER_INDEX.get(a) ?? 0) - (ORDER_INDEX.get(b) ?? 0),
  );
  return {ok: true, subjects: sorted};
}

/**
 * Sanitizes an untrusted array (e.g. from sessionStorage or FormData) by keeping
 * only canonical subjects in canonical order. Returns `[]` when empty or all 19.
 */
export function sanitizeFocusSubjectsList(input: readonly unknown[] | null | undefined): FocusSubject[] {
  if (!input || input.length === 0) return [];
  const seen = new Set<FocusSubject>();
  for (const raw of input) {
    if (isCanonicalSubject(raw)) seen.add(raw);
  }
  if (seen.size === 0 || seen.size === FOCUS_SUBJECTS.length) return [];
  return Array.from(seen).sort((a, b) => (ORDER_INDEX.get(a) ?? 0) - (ORDER_INDEX.get(b) ?? 0));
}

export function toggleFocusSubject(
  current: readonly FocusSubject[],
  subject: FocusSubject,
): FocusSubject[] {
  const next = new Set<FocusSubject>(current);
  if (next.has(subject)) {
    next.delete(subject);
  } else {
    next.add(subject);
  }
  if (next.size === 0 || next.size === FOCUS_SUBJECTS.length) {
    return [];
  }
  return Array.from(next).sort((a, b) => (ORDER_INDEX.get(a) ?? 0) - (ORDER_INDEX.get(b) ?? 0));
}

export function applySubjectGroupPreset(groupId: SubjectGroupId): FocusSubject[] {
  const preset = SUBJECT_GROUP_PRESETS.find((g) => g.id === groupId);
  if (!preset || preset.id === 'all') return [];
  return [...preset.subjects];
}

/**
 * Returns the active preset id when the current selection exactly matches one of the
 * four quick presets (`all` when empty), or `null` for a custom subset.
 */
export function activeSubjectGroup(selected: readonly string[]): SubjectGroupId | null {
  const clean = sanitizeFocusSubjectsList(selected);
  if (clean.length === 0) return 'all';
  for (const preset of SUBJECT_GROUP_PRESETS) {
    if (preset.id === 'all') continue;
    if (
      clean.length === preset.subjects.length &&
      preset.subjects.every((s, idx) => clean[idx] === s)
    ) {
      return preset.id;
    }
  }
  return null;
}

/**
 * Concise summary of active focus subjects for Home and Settings.
 * Returns `null` when all 19 subjects are active (empty/null/all 19).
 */
export function formatFocusSummary(subjects: readonly string[] | null | undefined): string | null {
  const clean = sanitizeFocusSubjectsList(subjects);
  if (clean.length === 0) return null;
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]}, ${clean[1]}`;
  return `${clean.length} subjects`;
}

/** Converts UI state (`[]` = all 19) into API payload (`null` = all 19). */
export function toFocusSubjectsPayload(selected: readonly FocusSubject[]): FocusSubject[] | null {
  const clean = sanitizeFocusSubjectsList(selected);
  return clean.length > 0 ? clean : null;
}
