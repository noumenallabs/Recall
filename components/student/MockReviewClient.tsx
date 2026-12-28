'use client';

import {createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {BookmarkButton} from '../ui/BookmarkButton';
import {Chip} from '../ui/Chip';
import {Button, LinkButton} from '../ui/Button';
import {OptionButton} from '../ui/OptionButton';
import {useAnnouncer} from '../ui/LiveRegion';
import {ChevronRight, StickyNote} from 'lucide-react';
import type {StudentActions} from './actions';
import {useStudentActions} from './actions-context';
import {BookmarkTagBar} from './BookmarkTagBar';
import {HighlightableStem} from './HighlightableStem';
import {QuestionIssueForm} from './QuestionIssueForm';
import {QuestionNoteEditor, QuestionNotePreview} from './QuestionNoteEditor';
import type {HighlightSyncStatus} from './useQuestionHighlights';
import {useShortcutsEnabled} from './shortcuts-pref';
import type {MockReviewItem, AnswerChangeKind, QuestionHighlights} from '../../lib/traps';
import {
  appendNoteSnippet,
  MAX_QUESTION_NOTE_LENGTH,
  normalizeQuestionHighlights,
  type TextRange,
} from '../../lib/question-tools';
import {PRESET_BOOKMARK_TAGS, type BookmarkTag} from '../../lib/bookmark-tags';
import {NEET_PG_TARGET_SEC, classifyPace, formatQuestionDuration} from '../../lib/pacing';
import {
  resolveReviewPracticeAction,
  type MockReviewFilter as ReviewFilter,
} from '../../lib/mock-practice-scope';
import {classifyReviewAnswerChange, formatOptionLetters, isChangedReviewItem} from '../../lib/answer-changes';

type TagActions = Pick<StudentActions, 'listBookmarkTagsAction' | 'createBookmarkTagAction' | 'toggleSavedItemTagAction'>;
type HighlightActions = Pick<StudentActions, 'saveQuestionHighlightsAction'>;
type MockReviewActions = Pick<StudentActions, 'toggleSavedItemAction' | 'saveQuestionNoteAction'> &
  Partial<TagActions> &
  Partial<HighlightActions>;

const EMPTY_RANGES: readonly TextRange[] = [];
const HIGHLIGHT_SAVE_DEBOUNCE_MS = 350;

const letter = (i: number) => String.fromCharCode(65 + i);

function joinLetters(indices: number[]): string {
  const letters = indices.map(letter);
  if (letters.length <= 1) return letters.join('');
  if (letters.length === 2) return `${letters[0]} and ${letters[1]}`;
  return `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`;
}
const CONFIDENCE: Record<'sure' | 'unsure' | 'guess', string> = {sure: 'Sure', unsure: 'Unsure', guess: 'Guess'};
const OUTCOME_LABEL: Record<MockReviewItem['outcome'], string> = {
  wrong: 'Wrong',
  skipped: 'Skipped',
  correct: 'Correct',
};
const CHANGE_LABEL: Record<AnswerChangeKind, string> = {
  right_to_wrong: 'Right to wrong',
  wrong_to_right: 'Wrong to right',
  wrong_to_wrong: 'Wrong to wrong',
};
const VALID_FILTERS: ReadonlySet<ReviewFilter> = new Set([
  'all',
  'wrong',
  'skipped',
  'marked',
  'correct',
  'slow',
  'rushed_wrong',
  'changed',
]);

function itemPace(it: MockReviewItem) {
  return classifyPace(it.elapsedMs, it.targetSeconds ?? NEET_PG_TARGET_SEC, it.outcome);
}

function isEditableOrFormTarget(target: HTMLElement | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest(
      'input,select,textarea,[contenteditable=true],[contenteditable=""],.mp-note-panel,.mp-review-card__report',
    ),
  );
}

export const REVIEW_PAGE_SIZE = 25;

/** What the student changed on this page, kept by the parent so a card shows it again after a filter hides it. */
type ReviewEdits = Map<
  string,
  {saved?: boolean; note?: string | null; tags?: string[]; highlights?: QuestionHighlights}
>;

type ReviewTags = {
  tags: BookmarkTag[];
  /** Fetches the student's own tags the first time a saved question needs them. */
  load: () => void;
  add: (tag: BookmarkTag) => void;
  actions: TagActions;
};

// Read only by the tag bars, so loading or adding a tag does not re-render every review card.
const ReviewTagsContext = createContext<ReviewTags | null>(null);

function useReviewTags(actions: MockReviewActions, fallback: TagActions): ReviewTags {
  const list = actions.listBookmarkTagsAction ?? fallback.listBookmarkTagsAction;
  const create = actions.createBookmarkTagAction ?? fallback.createBookmarkTagAction;
  const toggle = actions.toggleSavedItemTagAction ?? fallback.toggleSavedItemTagAction;
  const [tags, setTags] = useState<BookmarkTag[]>(() =>
    PRESET_BOOKMARK_TAGS.map((p) => ({key: p.key, label: p.label, isPreset: true, count: 0})),
  );
  const requestedRef = useRef(false);
  const load = useCallback(() => {
    if (requestedRef.current) return;
    requestedRef.current = true;
    void list(null, 'any').then((r) => {
      if (r.ok && r.data.tags.length > 0) setTags(r.data.tags);
      else requestedRef.current = false;
    });
  }, [list]);
  const add = useCallback((tag: BookmarkTag) => {
    setTags((prev) => (prev.some((t) => t.key === tag.key) ? prev : [...prev, tag]));
  }, []);
  return useMemo(
    () => ({
      tags,
      load,
      add,
      actions: {listBookmarkTagsAction: list, createBookmarkTagAction: create, toggleSavedItemTagAction: toggle},
    }),
    [tags, load, add, list, create, toggle],
  );
}

function ReviewCardTags({item, edits}: {item: MockReviewItem; edits: ReviewEdits}) {
  const shared = useContext(ReviewTagsContext);
  const [assigned, setAssigned] = useState<string[]>(() => edits.get(item.itemId)?.tags ?? item.tags ?? []);
  const [busyTags, setBusyTags] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const load = shared?.load;

  useEffect(() => {
    load?.();
  }, [load]);

  if (!shared) return null;
  const {tags, add, actions} = shared;

  async function toggle(tagKey: string): Promise<boolean> {
    if (busyTags[tagKey]) return false;
    setError(null);
    setBusyTags((prev) => ({...prev, [tagKey]: true}));
    try {
      const r = await actions.toggleSavedItemTagAction(item.itemId, tagKey);
      if (!r.ok) {
        setError(r.message);
        return false;
      }
      edits.set(item.itemId, {...edits.get(item.itemId), tags: r.data.tags});
      setAssigned(r.data.tags);
      return true;
    } finally {
      setBusyTags((prev) => ({...prev, [tagKey]: false}));
    }
  }

  async function create(label: string): Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}> {
    setError(null);
    const created = await actions.createBookmarkTagAction(label);
    if (!created.ok) return {ok: false, message: created.message};
    add(created.data);
    await toggle(created.data.key);
    return {ok: true, tag: created.data};
  }

  return (
    <BookmarkTagBar
      assignedTags={assigned}
      availableTags={tags}
      busyTags={busyTags}
      error={error}
      onToggleTag={toggle}
      onCreateTag={create}
    />
  );
}

export const MockReviewCard = memo(function MockReviewCard({
  item: it,
  position,
  edits,
  registerCard,
  actions,
  preview,
}: {
  item: MockReviewItem;
  position: number;
  edits: ReviewEdits;
  registerCard: (position: number, node: HTMLLIElement | null) => void;
  actions: MockReviewActions;
  preview: boolean;
}) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [isSaved, setIsSaved] = useState(() => edits.get(it.itemId)?.saved ?? Boolean(it.saved));
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [noteText, setNoteText] = useState<string | null>(() => {
    const edited = edits.get(it.itemId)?.note;
    return edited !== undefined ? edited : it.note ?? null;
  });
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteCaptureNotice, setNoteCaptureNotice] = useState<string | null>(null);
  const [noteAppendRequest, setNoteAppendRequest] = useState<{
    id: number;
    text: string;
    message?: string | null;
  } | null>(null);
  const noteAppendSeqRef = useRef(0);
  const [cardHighlights, setCardHighlights] = useState<QuestionHighlights>(() =>
    normalizeQuestionHighlights(edits.get(it.itemId)?.highlights ?? it.highlights),
  );
  const [highlightSyncStatus, setHighlightSyncStatus] = useState<HighlightSyncStatus>('idle');
  const highlightsRef = useRef<QuestionHighlights>(cardHighlights);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightPendingRef = useRef<QuestionHighlights | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);

  useEffect(() => {
    highlightsRef.current = cardHighlights;
  }, [cardHighlights]);

  const flushHighlights = useCallback(
    async (payload: QuestionHighlights) => {
      if (!it.versionId || !actions.saveQuestionHighlightsAction) {
        setHighlightSyncStatus('saved');
        return;
      }
      setHighlightSyncStatus('saving');
      try {
        const r = await actions.saveQuestionHighlightsAction(it.itemId, it.versionId, payload);
        if (!r.ok) {
          setHighlightSyncStatus('error');
          return;
        }
        const saved = normalizeQuestionHighlights(r.data);
        edits.set(it.itemId, {...edits.get(it.itemId), highlights: saved});
        setHighlightSyncStatus('saved');
      } catch {
        setHighlightSyncStatus('error');
      }
    },
    [actions, edits, it.itemId, it.versionId],
  );

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
      if (highlightPendingRef.current) {
        const pending = highlightPendingRef.current;
        highlightPendingRef.current = null;
        if (it.versionId && actions.saveQuestionHighlightsAction) {
          void actions.saveQuestionHighlightsAction(it.itemId, it.versionId, pending);
        }
      }
    };
  }, [actions, it.itemId, it.versionId]);

  const scheduleHighlightSave = useCallback(
    (next: QuestionHighlights) => {
      const normalized = normalizeQuestionHighlights(next);
      highlightsRef.current = normalized;
      setCardHighlights(normalized);
      edits.set(it.itemId, {...edits.get(it.itemId), highlights: normalized});
      if (!it.versionId || !actions.saveQuestionHighlightsAction) {
        setHighlightSyncStatus('saved');
        return;
      }
      highlightPendingRef.current = normalized;
      setHighlightSyncStatus('saving');
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = setTimeout(() => {
        highlightTimerRef.current = null;
        const pending = highlightPendingRef.current;
        highlightPendingRef.current = null;
        if (pending) void flushHighlights(pending);
      }, HIGHLIGHT_SAVE_DEBOUNCE_MS);
    },
    [actions, edits, flushHighlights, it.itemId, it.versionId],
  );

  const handleStemHighlightsChange = useCallback(
    (nextStem: TextRange[]) => {
      scheduleHighlightSave({
        stem: nextStem,
        rationales: highlightsRef.current.rationales,
      });
    },
    [scheduleHighlightSave],
  );

  const handleRationaleHighlightsChange = useCallback(
    (optionIndex: number, nextRanges: TextRange[]) => {
      const nextRationales = {...highlightsRef.current.rationales};
      if (nextRanges.length > 0) {
        nextRationales[String(optionIndex)] = nextRanges;
      } else {
        delete nextRationales[String(optionIndex)];
      }
      scheduleHighlightSave({
        stem: highlightsRef.current.stem,
        rationales: nextRationales,
      });
    },
    [scheduleHighlightSave],
  );

  const pace = itemPace(it);
  const changeKind = classifyReviewAnswerChange(it);
  const hasTime = typeof it.elapsedMs === 'number' && Number.isFinite(it.elapsedMs);
  const durationText = hasTime ? formatQuestionDuration(it.elapsedMs) : null;
  const paceSuffix =
    pace === 'overtime' ? ' · Slow' : pace === 'rushed_wrong' ? ' · Rushed' : '';
  const otherDistractors = it.options
    .map((o, index) => ({index, rationale: o.rationale?.trim() ?? ''}))
    .filter(
      ({index, rationale}) =>
        !it.answerIndices.includes(index) &&
        !it.selectedIndices.includes(index) &&
        rationale.length > 0,
    );
  const itemLabel = `Q${it.itemIndex + 1}, ${it.title}`;

  function showSaved(saved: boolean) {
    // Unsaving a question also removes its tags on the server.
    edits.set(it.itemId, {...edits.get(it.itemId), saved, ...(saved ? {} : {tags: []})});
    setIsSaved(saved);
    announcePolite(saved ? 'Question saved.' : 'Removed from saved.');
  }

  function showNote(note: string | null) {
    edits.set(it.itemId, {...edits.get(it.itemId), note});
    setNoteText(note);
  }

  async function handleToggleSave() {
    if (saveBusy) return;
    setSaveError(null);
    if (preview) {
      showSaved(!isSaved);
      return;
    }
    setSaveBusy(true);
    try {
      const r = await actions.toggleSavedItemAction(it.itemId);
      if (!r.ok) {
        setSaveError(r.message);
        announceAssertive(r.message);
        return;
      }
      showSaved(r.data.saved);
    } finally {
      setSaveBusy(false);
    }
  }

  function handleToggleNote() {
    setIsNoteOpen((prev) => !prev);
    setNoteError(null);
    setNoteCaptureNotice(null);
  }

  async function handleSaveNote(text: string): Promise<boolean> {
    if (noteBusy) return false;
    const trimmed = text.trim();
    setNoteError(null);
    if (preview) {
      showNote(trimmed || null);
      return true;
    }
    setNoteBusy(true);
    try {
      const r = await actions.saveQuestionNoteAction(it.itemId, trimmed);
      if (!r.ok) {
        setNoteError(r.message);
        return false;
      }
      showNote(r.data.note);
      return true;
    } finally {
      setNoteBusy(false);
    }
  }

  async function handleAddToNote(snippet: string) {
    const clean = snippet.trim();
    if (!clean) return;
    if (isNoteOpen) {
      const seq = ++noteAppendSeqRef.current;
      setNoteAppendRequest({id: seq, text: clean});
      announcePolite('Added to note draft.');
      return;
    }
    const appended = appendNoteSnippet(noteText ?? '', clean, MAX_QUESTION_NOTE_LENGTH);
    if (appended.status === 'full') {
      const msg = `Note is at the ${MAX_QUESTION_NOTE_LENGTH}-character limit.`;
      setNoteCaptureNotice(msg);
      announcePolite(msg);
      return;
    }
    if (appended.status === 'empty') return;
    const ok = await handleSaveNote(appended.nextNote);
    if (ok) {
      const msg = appended.status === 'truncated'
        ? `Added to note (trimmed to ${MAX_QUESTION_NOTE_LENGTH} characters).`
        : 'Added to note.';
      setNoteCaptureNotice(msg);
      announcePolite(msg);
    }
  }

  return (
    <li
      ref={(node) => registerCard(position, node)}
      tabIndex={-1}
      className="ui-card student-section mp-review-card"
    >
      <div className="mp-review-card__meta">
        <p className="ui-small student-muted ui-num">
          Q{it.itemIndex + 1} · Section {it.sectionIndex + 1} · {it.subject} · {it.title}
          {it.confidence ? ` · ${CONFIDENCE[it.confidence]}` : ''}
        </p>
        <div className="mp-review-card__badges">
          <span className="mp-review-badge ui-small" data-outcome={it.outcome}>
            {OUTCOME_LABEL[it.outcome]}
          </span>
          {changeKind && it.initialSelectedIndices && it.initialSelectedIndices.length > 0 ? (
            <span className="mp-review-badge ui-small ui-num" data-change={changeKind}>
              First {formatOptionLetters(it.initialSelectedIndices)}, final {formatOptionLetters(it.selectedIndices)} · {CHANGE_LABEL[changeKind]}
            </span>
          ) : null}
          {durationText ? (
            <span
              className="mp-review-badge ui-small ui-num"
              data-pace={pace === 'overtime' ? 'slow' : pace === 'rushed_wrong' ? 'rushed' : 'ok'}
            >
              {durationText}{paceSuffix}
            </span>
          ) : null}
          {it.marked ? (
            <span className="mp-review-badge ui-small" data-outcome="marked">
              Marked
            </span>
          ) : null}
        </div>
      </div>
      <div className="q2-stem">
        <HighlightableStem
          stem={it.stem}
          highlights={cardHighlights.stem}
          onChangeHighlights={handleStemHighlightsChange}
          enableShortcut={false}
          syncStatus={highlightSyncStatus}
          onAddToNote={(snippet) => {
            void handleAddToNote(snippet);
          }}
        />
      </div>
      <div className="q2-options q2-options--compact" role="list">
        {it.options.map((o, i) => {
          const isKey = it.answerIndices.includes(i);
          const picked = it.selectedIndices.includes(i);
          return (
            <div role="listitem" key={i}>
              <OptionButton
                letter={letter(i)}
                state={isKey ? 'correct' : picked ? 'wrong' : 'dimmed'}
                disabled
                compact
              >
                {o.text}
              </OptionButton>
              {o.rationale && (isKey || picked) ? (
                <section className={isKey ? 'q2-why q2-why--ok' : 'q2-why q2-why--wrong'}>
                  <p>
                    <strong>{isKey ? `Why ${letter(i)}.` : `Why not ${letter(i)}.`}</strong>{' '}
                    <HighlightableStem
                      variant="rationale"
                      stem={o.rationale}
                      highlights={cardHighlights.rationales[String(i)] ?? EMPTY_RANGES}
                      onChangeHighlights={(next) => handleRationaleHighlightsChange(i, next)}
                      enableShortcut={false}
                      toolbarLabel={`Highlight explanation for option ${letter(i)}`}
                      onAddToNote={(snippet) => {
                        void handleAddToNote(snippet);
                      }}
                    />
                  </p>
                </section>
              ) : null}
            </div>
          );
        })}
      </div>
      {otherDistractors.length > 0 ? (
        <div className="q2-others">
          <button
            type="button"
            className="q2-others__toggle"
            aria-expanded={othersOpen}
            onClick={() => setOthersOpen((prev) => !prev)}
          >
            <ChevronRight
              size={15}
              className={`q2-others__chev${othersOpen ? ' q2-others__chev--open' : ''}`}
              aria-hidden="true"
            />
            <span>Why not {joinLetters(otherDistractors.map((d) => d.index))}</span>
          </button>
          {othersOpen ? (
            <div className="q2-others__list">
              {otherDistractors.map(({index, rationale}) => (
                <section key={`other-${index}`} className="q2-why q2-why--other">
                  <p>
                    <strong>Why not {letter(index)}.</strong>{' '}
                    <HighlightableStem
                      variant="rationale"
                      stem={rationale}
                      highlights={cardHighlights.rationales[String(index)] ?? EMPTY_RANGES}
                      onChangeHighlights={(next) => handleRationaleHighlightsChange(index, next)}
                      enableShortcut={false}
                      toolbarLabel={`Highlight explanation for option ${letter(index)}`}
                      onAddToNote={(snippet) => {
                        void handleAddToNote(snippet);
                      }}
                    />
                  </p>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <hr className="mp-review-card__rule" />
      <div className="mp-review-card__actions">
        <div className="mp-review-card__primary-actions">
          <BookmarkButton
            saved={isSaved}
            busy={saveBusy}
            itemLabel={itemLabel}
            onClick={() => void handleToggleSave()}
          />
          <button
            type="button"
            className="mp-note-btn"
            aria-expanded={isNoteOpen}
            aria-label={`Note for ${itemLabel}`}
            onClick={handleToggleNote}
          >
            <StickyNote size={16} strokeWidth={1.7} aria-hidden="true" />
            <span>Note</span>
          </button>
        </div>
        {it.versionId ? (
          <div className="mp-review-card__report">
            <QuestionIssueForm itemId={it.itemId} versionId={it.versionId} />
          </div>
        ) : null}
      </div>
      {saveError ? (
        <p className="mp-note-panel__error ui-small" role="alert">
          {saveError}
        </p>
      ) : null}
      {isSaved ? <ReviewCardTags item={it} edits={edits} /> : null}
      {isNoteOpen ? (
        <QuestionNoteEditor
          note={noteText}
          busy={noteBusy}
          error={noteError}
          externalStatus={noteCaptureNotice}
          appendRequest={noteAppendRequest}
          itemLabel={itemLabel}
          onSave={handleSaveNote}
          onClose={handleToggleNote}
        />
      ) : noteText ? (
        <>
          {noteCaptureNotice ? (
            <p className="mp-note-capture-notice" role="status">
              {noteCaptureNotice}
            </p>
          ) : null}
          <QuestionNotePreview
            note={noteText}
            itemLabel={itemLabel}
            onEdit={handleToggleNote}
          />
        </>
      ) : noteCaptureNotice ? (
        <p className="mp-note-capture-notice" role="status">
          {noteCaptureNotice}
        </p>
      ) : null}
    </li>
  );
});

export function MockReviewClient({
  sessionId,
  items,
  preview = false,
  actions,
}: {
  sessionId: string;
  items: ReadonlyArray<MockReviewItem>;
  preview?: boolean;
  actions?: MockReviewActions;
}) {
  const {actions: ctxActions} = useStudentActions();
  const act: MockReviewActions = useMemo(
    () => ({
      ...(actions ?? ctxActions),
      saveQuestionHighlightsAction:
        actions?.saveQuestionHighlightsAction ?? ctxActions.saveQuestionHighlightsAction,
    }),
    [actions, ctxActions],
  );
  const reviewTags = useReviewTags(act, ctxActions);
  const {announcePolite} = useAnnouncer();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const hasInteractedRef = useRef(false);
  const cardRefs = useRef<Array<HTMLLIElement | null>>([]);

  const editsRef = useRef<ReviewEdits>(new Map());
  const [visibleLimit, setVisibleLimit] = useState(REVIEW_PAGE_SIZE);
  const registerCard = useCallback((position: number, node: HTMLLIElement | null) => {
    cardRefs.current[position] = node;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const raw = new URLSearchParams(window.location.search).get('filter') as ReviewFilter | null;
    if (raw && VALID_FILTERS.has(raw)) {
      setFilter(raw);
    }
  }, []);

  const counts = useMemo(() => {
    let wrong = 0;
    let skipped = 0;
    let marked = 0;
    let correct = 0;
    let sureMisses = 0;
    let slow = 0;
    let rushedWrong = 0;
    let needsReview = 0;
    let changed = 0;
    for (const it of items) {
      if (it.outcome === 'wrong') {
        wrong += 1;
        if (it.confidence === 'sure') sureMisses += 1;
      } else if (it.outcome === 'skipped') {
        skipped += 1;
      } else if (it.outcome === 'correct') {
        correct += 1;
      }
      if (it.marked) marked += 1;
      if (it.outcome === 'wrong' || it.outcome === 'skipped' || it.marked) needsReview += 1;
      const pace = itemPace(it);
      if (pace === 'overtime') slow += 1;
      if (pace === 'rushed_wrong') rushedWrong += 1;
      if (isChangedReviewItem(it)) changed += 1;
    }
    return {all: items.length, wrong, skipped, marked, correct, sureMisses, slow, rushedWrong, needsReview, changed};
  }, [items]);

  const visible = useMemo(() => {
    switch (filter) {
      case 'wrong':
        return items.filter((it) => it.outcome === 'wrong');
      case 'skipped':
        return items.filter((it) => it.outcome === 'skipped');
      case 'marked':
        return items.filter((it) => it.marked);
      case 'correct':
        return items.filter((it) => it.outcome === 'correct');
      case 'slow':
        return items.filter((it) => itemPace(it) === 'overtime');
      case 'rushed_wrong':
        return items.filter((it) => itemPace(it) === 'rushed_wrong');
      case 'changed':
        return items.filter((it) => isChangedReviewItem(it));
      default:
        return items;
    }
  }, [filter, items]);

  const shown = useMemo(() => visible.slice(0, visibleLimit), [visible, visibleLimit]);

  useEffect(() => {
    cardRefs.current.length = shown.length;
  }, [shown.length]);

  useEffect(() => {
    if (!shortcutsEnabled || shown.length === 0) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (document.querySelector('[data-reading-popover="true"]')) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (isEditableOrFormTarget(target)) return;

      const lower = event.key.toLowerCase();
      const direction = lower === 'j' || lower === 'n' ? 1 : lower === 'k' || lower === 'p' ? -1 : 0;
      if (direction === 0) return;

      const cards = cardRefs.current.slice(0, shown.length);
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const currentIdx = activeEl
        ? cards.findIndex((card) => Boolean(card && (card === activeEl || card.contains(activeEl))))
        : -1;

      const nextIdx =
        currentIdx === -1
          ? direction > 0
            ? 0
            : shown.length - 1
          : Math.max(0, Math.min(shown.length - 1, currentIdx + direction));

      const nextCard = cards[nextIdx];
      if (!nextCard) return;

      event.preventDefault();
      nextCard.focus({preventScroll: true});
      const reducedMotion =
        typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      nextCard.scrollIntoView({block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth'});
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsEnabled, shown.length]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    if (visible.length === 0) {
      announcePolite('No questions match this filter.');
    } else {
      announcePolite(`Showing ${visible.length} ${visible.length === 1 ? 'question' : 'questions'}.`);
    }
  }, [filter, visible.length, announcePolite]);

  const practiceAction = useMemo(
    () => (visible.length > 0 ? resolveReviewPracticeAction(filter, counts) : null),
    [filter, counts, visible.length],
  );

  const filters: ReadonlyArray<{id: ReviewFilter; label: string; count: number}> = [
    {id: 'all', label: 'All', count: counts.all},
    {id: 'wrong', label: 'Wrong', count: counts.wrong},
    {id: 'skipped', label: 'Skipped', count: counts.skipped},
    {id: 'marked', label: 'Marked', count: counts.marked},
    {id: 'correct', label: 'Correct', count: counts.correct},
    {id: 'slow', label: 'Slow', count: counts.slow},
    {id: 'rushed_wrong', label: 'Rushed wrong', count: counts.rushedWrong},
    {id: 'changed', label: 'Changed', count: counts.changed},
  ];

  return (
    <>
      <p className="ui-small student-muted ui-num">
        {counts.all} {counts.all === 1 ? 'question' : 'questions'} · {counts.wrong} wrong, {counts.skipped} skipped, {counts.correct} correct
        {counts.sureMisses > 0 ? ` · ${counts.sureMisses} Sure misses shown first` : ''}.
      </p>

      <div className="mp-review-filters" role="group" aria-label="Filter review questions">
        {filters.map((f) => (
          <Chip
            key={f.id}
            selected={filter === f.id}
            showCheck={false}
            count={`(${f.count})`}
            onClick={() => {
              hasInteractedRef.current = true;
              setFilter(f.id);
              setVisibleLimit(REVIEW_PAGE_SIZE);
            }}
          >
            {f.label}
          </Chip>
        ))}
      </div>

      {practiceAction ? (
        <div className="mp-review-cta">
          <LinkButton
            href={`/practice?mock=${sessionId}&scope=${practiceAction.scope}&from=review`}
            size="lg"
            className="student-cta"
          >
            {practiceAction.label}
          </LinkButton>
          <p className="ui-small student-muted ui-num mp-review-cta__helper">
            {practiceAction.helper}
          </p>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <section className="ui-card student-section">
          <p className="ui-small student-muted">No questions match this filter.</p>
        </section>
      ) : (
        <>
          <ReviewTagsContext.Provider value={reviewTags}>
            <ol className="mp-review-list" aria-label="Mock review questions">
              {shown.map((it, position) => (
                <MockReviewCard
                  key={it.itemIndex}
                  item={it}
                  position={position}
                  edits={editsRef.current}
                  registerCard={registerCard}
                  actions={act}
                  preview={preview}
                />
              ))}
            </ol>
          </ReviewTagsContext.Provider>
          {visible.length > shown.length ? (
            <Button
              variant="secondary"
              onClick={() => setVisibleLimit((prev) => prev + REVIEW_PAGE_SIZE)}
            >
              Show more
            </Button>
          ) : null}
        </>
      )}

      <LinkButton href="/mock" variant="secondary">Back to Timed mock</LinkButton>
    </>
  );
}
