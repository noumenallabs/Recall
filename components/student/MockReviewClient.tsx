'use client';

import {createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import dynamic from 'next/dynamic';
import {BookmarkButton} from '../ui/BookmarkButton';
import {Chip} from '../ui/Chip';
import {Button, LinkButton} from '../ui/Button';
import {SelectField} from '../ui/Field';
import {OptionButton} from '../ui/OptionButton';
import {ShareBar} from '../ui/ShareBar';
import {Sheet} from '../ui/Sheet';
import {useAnnouncer} from '../ui/LiveRegion';
import {ChevronRight, Layers, LayoutGrid, StickyNote} from 'lucide-react';
import type {StudentActions} from './actions';
import {useStudentActions} from './actions-context';
import {BookmarkTagBar} from './BookmarkTagBar';
import {ConceptSummaryCard} from './ConceptSummaryCard';
import {HighlightableStem} from './HighlightableStem';
import {QuestionIssueForm} from './QuestionIssueForm';
import {QuestionNoteEditor, QuestionNotePreview} from './QuestionNoteEditor';
import {ReviewPalette} from './ReviewPalette';
import {SourcesList} from './QuestionView';
import {hasOpenModal, isEditableTarget, isExamToolTarget} from './shortcut-guards';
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
  buildMockPracticeHref,
  buildMockReviewQuery,
  parseMockReviewFilter,
  parseMockSectionParam,
  resolveReviewPracticeAction,
  type MockReviewFilter as ReviewFilter,
} from '../../lib/mock-practice-scope';
import {classifyReviewAnswerChange, formatOptionLetters, isChangedReviewItem} from '../../lib/answer-changes';
import {isReadingPopoverFocused} from '../../lib/reading-prefs';

type TagActions = Pick<StudentActions, 'listBookmarkTagsAction' | 'createBookmarkTagAction' | 'toggleSavedItemTagAction'>;
type HighlightActions = Pick<StudentActions, 'saveQuestionHighlightsAction'>;
type MockReviewActions = Pick<StudentActions, 'toggleSavedItemAction' | 'saveQuestionNoteAction'> &
  Partial<TagActions> &
  Partial<HighlightActions>;

const EMPTY_RANGES: readonly TextRange[] = [];
const EMPTY_SOURCES: readonly {label: string; url: string}[] = [];
const HIGHLIGHT_SAVE_DEBOUNCE_MS = 350;

const LazyFlashcardComposer = dynamic(
  () => import('./FlashcardComposer').then((mod) => mod.FlashcardComposer),
  {ssr: false},
);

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

function itemPace(it: MockReviewItem) {
  return classifyPace(it.elapsedMs, it.targetSeconds ?? NEET_PG_TARGET_SEC, it.outcome);
}

function isEditableOrFormTarget(target: HTMLElement | null): boolean {
  if (!target) return false;
  if (isEditableTarget(target)) return true;
  return Boolean(target.closest('.mp-note-panel,.mp-review-card__report,.fc-composer'));
}

export const REVIEW_PAGE_SIZE = 25;

/** What the student changed on this page, kept by the parent so a card shows it again after a filter hides it. */
type ReviewEdits = Map<
  string,
  {saved?: boolean; note?: string | null; tags?: string[]; highlights?: QuestionHighlights; flashcardCount?: number}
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
  const isNoteOpenRef = useRef(isNoteOpen);
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteCaptureNotice, setNoteCaptureNotice] = useState<string | null>(null);
  const [pendingCaptureNote, setPendingCaptureNote] = useState<{
    text: string;
    status: 'appended' | 'truncated';
  } | null>(null);
  const [noteAppendRequest, setNoteAppendRequest] = useState<{
    id: number;
    text: string;
    mode?: 'append' | 'replace';
    message?: string | null;
  } | null>(null);
  const noteAppendSeqRef = useRef(0);
  const appliedNoteAppendIdRef = useRef(0);
  const [cardHighlights, setCardHighlights] = useState<QuestionHighlights>(() =>
    normalizeQuestionHighlights(edits.get(it.itemId)?.highlights ?? it.highlights),
  );
  const [highlightSyncStatus, setHighlightSyncStatus] = useState<HighlightSyncStatus>('idle');
  const highlightsRef = useRef<QuestionHighlights>(cardHighlights);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightPendingRef = useRef<QuestionHighlights | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);
  const [isFlashcardOpen, setIsFlashcardOpen] = useState(false);
  const [flashcardCount, setFlashcardCount] = useState<number>(
    () => edits.get(it.itemId)?.flashcardCount ?? it.flashcardCount ?? 0,
  );
  const [flashcardDraft, setFlashcardDraft] = useState<{
    front: string;
    back: string;
    cardType: 'basic' | 'cloze';
    seq: number;
  }>({front: '', back: '', cardType: 'cloze', seq: 0});

  useEffect(() => {
    isNoteOpenRef.current = isNoteOpen;
  }, [isNoteOpen]);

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
    setNoteCaptureNotice(null);
    if (preview) {
      showNote(trimmed || null);
      setPendingCaptureNote(null);
      return true;
    }
    setNoteBusy(true);
    try {
      const r = await actions.saveQuestionNoteAction(it.itemId, trimmed);
      if (!r.ok) {
        setNoteError(r.message);
        if (!isNoteOpenRef.current) {
          announceAssertive(r.message);
        }
        return false;
      }
      showNote(r.data.note);
      setPendingCaptureNote(null);
      return true;
    } finally {
      setNoteBusy(false);
    }
  }

  async function handleAddToNote(snippet: string) {
    const clean = snippet.trim();
    if (!clean) return;
    setNoteError(null);
    setNoteCaptureNotice(null);
    if (isNoteOpen) {
      const seq = ++noteAppendSeqRef.current;
      setNoteAppendRequest({id: seq, mode: 'append', text: clean});
      return;
    }
    const baseNote = pendingCaptureNote?.text ?? noteText ?? '';
    const appended = appendNoteSnippet(baseNote, clean, MAX_QUESTION_NOTE_LENGTH);
    if (appended.status === 'full') {
      const msg = `Note is at the ${MAX_QUESTION_NOTE_LENGTH}-character limit.`;
      setNoteCaptureNotice(msg);
      announcePolite(msg);
      return;
    }
    if (appended.status === 'empty') return;
    const ok = await handleSaveNote(appended.nextNote);
    if (ok) {
      const msg =
        appended.status === 'truncated'
          ? `Added to note (trimmed to ${MAX_QUESTION_NOTE_LENGTH} characters).`
          : 'Added to note.';
      setNoteCaptureNotice(msg);
      announcePolite(msg);
    } else {
      setPendingCaptureNote({text: appended.nextNote, status: appended.status});
    }
  }

  async function handleRetryCaptureNote() {
    if (!pendingCaptureNote || noteBusy) return;
    const {text, status} = pendingCaptureNote;
    const ok = await handleSaveNote(text);
    if (ok) {
      const msg =
        status === 'truncated'
          ? `Added to note (trimmed to ${MAX_QUESTION_NOTE_LENGTH} characters).`
          : 'Added to note.';
      setNoteCaptureNotice(msg);
      announcePolite(msg);
    }
  }

  function handleOpenPendingCaptureInEditor() {
    if (!pendingCaptureNote) return;
    const seq = ++noteAppendSeqRef.current;
    setNoteAppendRequest({
      id: seq,
      mode: 'replace',
      text: pendingCaptureNote.text,
      message: 'Unsaved snippet ready to save.',
    });
    setIsNoteOpen(true);
    setNoteError(null);
    setNoteCaptureNotice(null);
  }

  const optionShares = it.optionShares && it.optionShares.attempts >= 50 ? it.optionShares : null;
  const shareByIndex = useMemo(
    () => new Map((optionShares?.shares ?? []).map((s) => [s.optionIndex, s.pct])),
    [optionShares],
  );
  const reviewedDay =
    it.reviewedAt && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(it.reviewedAt) ? it.reviewedAt.slice(0, 10) : null;

  function handleCreateFlashcardFromSelection(snippet: string) {
    const clean = snippet.trim();
    if (!clean) return;
    setFlashcardDraft((prev) => ({
      front: clean,
      back: '',
      cardType: 'cloze',
      seq: prev.seq + 1,
    }));
    setIsFlashcardOpen(true);
  }

  function handleToggleFlashcardComposer() {
    if (isFlashcardOpen) {
      setIsFlashcardOpen(false);
      return;
    }
    const primaryAnswerIndex = it.answerIndices[0];
    const primaryOpt = primaryAnswerIndex !== undefined ? it.options[primaryAnswerIndex] : undefined;
    const primaryRationale = primaryOpt?.rationale?.trim() ?? '';
    const useCloze = primaryRationale.length > 0;
    setFlashcardDraft((prev) => ({
      front: useCloze ? primaryRationale : it.stem,
      back: primaryOpt?.text ?? '',
      cardType: useCloze ? 'cloze' : 'basic',
      seq: prev.seq + 1,
    }));
    setIsFlashcardOpen(true);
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
          onCreateFlashcard={handleCreateFlashcardFromSelection}
        />
      </div>
      <div className="q2-options q2-options--compact" role="list">
        {it.options.map((o, i) => {
          const isKey = it.answerIndices.includes(i);
          const picked = it.selectedIndices.includes(i);
          const pct = shareByIndex.get(i) ?? 0;
          return (
            <div role="listitem" key={i} className="mp-option-wrap">
              <OptionButton
                letter={letter(i)}
                state={isKey ? 'correct' : picked ? 'wrong' : 'dimmed'}
                disabled
                compact
              >
                {o.text}
              </OptionButton>
              {optionShares ? (
                <ShareBar
                  percent={pct}
                  isCorrect={isKey}
                  isPicked={picked && !isKey}
                  label={`${pct}% picked option ${letter(i)}`}
                />
              ) : null}
              {o.rationale && (isKey || picked) ? (
                <section className={isKey ? 'q2-why q2-why--ok' : 'q2-why q2-why--wrong'}>
                  <HighlightableStem
                    variant="rationale"
                    prefix={<strong>{isKey ? `Why ${letter(i)}.` : `Why not ${letter(i)}.`}</strong>}
                    stem={o.rationale}
                    highlights={cardHighlights.rationales[String(i)] ?? EMPTY_RANGES}
                    onChangeHighlights={(next) => handleRationaleHighlightsChange(i, next)}
                    enableShortcut={false}
                    toolbarLabel={`Highlight explanation for option ${letter(i)}`}
                    onAddToNote={(snippet) => {
                      void handleAddToNote(snippet);
                    }}
                    onCreateFlashcard={handleCreateFlashcardFromSelection}
                  />
                </section>
              ) : null}
            </div>
          );
        })}
      </div>
      {optionShares ? (
        <p className="ui-small student-muted ui-num">
          Share who picked each option, from {optionShares.attempts.toLocaleString('en-IN')} first attempts.
        </p>
      ) : null}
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
                  <HighlightableStem
                    variant="rationale"
                    prefix={<strong>Why not {letter(index)}.</strong>}
                    stem={rationale}
                    highlights={cardHighlights.rationales[String(index)] ?? EMPTY_RANGES}
                    onChangeHighlights={(next) => handleRationaleHighlightsChange(index, next)}
                    enableShortcut={false}
                    toolbarLabel={`Highlight explanation for option ${letter(index)}`}
                    onAddToNote={(snippet) => {
                      void handleAddToNote(snippet);
                    }}
                    onCreateFlashcard={handleCreateFlashcardFromSelection}
                  />
                </section>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <ConceptSummaryCard
        summary={it.conceptSummary}
        conceptId={it.conceptId}
        fallbackTitle={it.title}
        preview={preview}
      />
      <details className="student-review-details">
        <summary>Sources</summary>
        <SourcesList
          reviewBasis={it.reviewBasis}
          reviewed={reviewedDay}
          shownVersion={it.versionId}
          sources={it.sources ?? EMPTY_SOURCES}
        />
      </details>
      <hr className="mp-review-card__rule ui-print-hide" />
      <div className="mp-review-card__actions ui-print-hide">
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
          <button
            type="button"
            className="mp-note-btn fc-trigger-btn"
            aria-expanded={isFlashcardOpen}
            aria-label={`Create flashcard for ${itemLabel}`}
            onClick={handleToggleFlashcardComposer}
          >
            <Layers size={16} strokeWidth={1.7} aria-hidden="true" />
            <span>Create flashcard</span>
            {flashcardCount > 0 ? (
              <span className="fc-count-badge ui-num">
                {flashcardCount} {flashcardCount === 1 ? 'card' : 'cards'}
              </span>
            ) : null}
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
      {isFlashcardOpen ? (
        <LazyFlashcardComposer
          key={`${it.itemId}-${flashcardDraft.seq}`}
          initialFront={flashcardDraft.front}
          initialBack={flashcardDraft.back}
          initialCardType={flashcardDraft.cardType}
          sourceItemId={preview ? null : it.itemId}
          sourceSubject={it.subject}
          sourceTitle={it.title}
          onSaved={() => {
            const nextCount = flashcardCount + 1;
            setFlashcardCount(nextCount);
            edits.set(it.itemId, {...edits.get(it.itemId), flashcardCount: nextCount});
            setIsFlashcardOpen(false);
          }}
          onClose={() => setIsFlashcardOpen(false)}
        />
      ) : null}
      {isNoteOpen ? (
        <QuestionNoteEditor
          note={noteText}
          busy={noteBusy}
          error={noteError}
          externalStatus={noteCaptureNotice}
          initialDraft={pendingCaptureNote?.text ?? null}
          onDraftChange={(nextDraft) => {
            if (nextDraft === null) setPendingCaptureNote(null);
          }}
          appendRequest={noteAppendRequest}
          appliedAppendIdRef={appliedNoteAppendIdRef}
          itemLabel={itemLabel}
          onSave={handleSaveNote}
          onClose={handleToggleNote}
        />
      ) : (
        <>
          {noteError ? (
            <div className="mp-note-panel__guard">
              <p className="mp-note-panel__error ui-small" role="alert">
                {noteError}
              </p>
              {pendingCaptureNote ? (
                <div className="mp-note-panel__guard-actions">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={noteBusy}
                    aria-label={`Retry save for ${itemLabel}`}
                    onClick={() => void handleRetryCaptureNote()}
                  >
                    Retry save
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    disabled={noteBusy}
                    aria-label={`Open editor for ${itemLabel}`}
                    onClick={handleOpenPendingCaptureInEditor}
                  >
                    Open editor
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          {noteCaptureNotice ? (
            <p className="mp-note-capture-notice" role="status">
              {noteCaptureNotice}
            </p>
          ) : null}
          {noteText ? (
            <QuestionNotePreview
              note={noteText}
              itemLabel={itemLabel}
              onEdit={handleToggleNote}
            />
          ) : null}
        </>
      )}
    </li>
  );
});

function matchesOutcomeFilter(it: MockReviewItem, filter: ReviewFilter): boolean {
  switch (filter) {
    case 'wrong':
      return it.outcome === 'wrong';
    case 'skipped':
      return it.outcome === 'skipped';
    case 'marked':
      return it.marked;
    case 'correct':
      return it.outcome === 'correct';
    case 'slow':
      return itemPace(it) === 'overtime';
    case 'rushed_wrong':
      return itemPace(it) === 'rushed_wrong';
    case 'changed':
      return isChangedReviewItem(it);
    default:
      return true;
  }
}

export function MockReviewClient({
  sessionId,
  items,
  initialFilter = 'all',
  preview = false,
  actions,
}: {
  sessionId: string;
  items: ReadonlyArray<MockReviewItem>;
  initialFilter?: ReviewFilter;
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
  const [filter, setFilter] = useState<ReviewFilter>(() => parseMockReviewFilter(initialFilter));
  const [section, setSection] = useState<number | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [activeItemIndex, setActiveItemIndex] = useState<number | null>(null);
  const [paletteSheetOpen, setPaletteSheetOpen] = useState(false);
  const hasInteractedRef = useRef(false);
  const hydratedUrlRef = useRef(false);
  const pendingJumpRef = useRef<number | null>(null);
  const pendingMobileJumpFocusRef = useRef(false);
  const cardRefs = useRef<Array<HTMLLIElement | null>>([]);
  const desktopJumpInputRef = useRef<HTMLInputElement | null>(null);
  const mobileJumpInputRef = useRef<HTMLInputElement | null>(null);

  const editsRef = useRef<ReviewEdits>(new Map());
  const [visibleLimit, setVisibleLimit] = useState(REVIEW_PAGE_SIZE);
  const registerCard = useCallback((position: number, node: HTMLLIElement | null) => {
    cardRefs.current[position] = node;
  }, []);

  const sectionOptions = useMemo(() => {
    const map = new Map<number, {sectionIndex: number; minQ: number; maxQ: number; count: number}>();
    for (const it of items) {
      const qNum = it.itemIndex + 1;
      const existing = map.get(it.sectionIndex);
      if (existing) {
        existing.minQ = Math.min(existing.minQ, qNum);
        existing.maxQ = Math.max(existing.maxQ, qNum);
        existing.count += 1;
      } else {
        map.set(it.sectionIndex, {sectionIndex: it.sectionIndex, minQ: qNum, maxQ: qNum, count: 1});
      }
    }
    return [...map.values()].sort((a, b) => a.sectionIndex - b.sectionIndex);
  }, [items]);

  const allSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const it of items) set.add(it.subject);
    return set;
  }, [items]);

  const maxQuestionNumber = useMemo(
    () => items.reduce((max, it) => Math.max(max, it.itemIndex + 1), items.length),
    [items],
  );

  // Hydrate filter, section, subject, and q jump target from URL query parameters.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location?.search ?? '');
    const rawFilter = sp.get('filter');
    const nextFilter: ReviewFilter = parseMockReviewFilter(rawFilter);

    const rawSection = parseMockSectionParam(sp.get('section'));
    const validSections = new Set(sectionOptions.map((s) => s.sectionIndex));
    const nextSection = rawSection !== null && validSections.has(rawSection) ? rawSection : null;

    const rawSubject = sp.get('subject')?.trim() ?? '';
    const nextSubject = rawSubject && allSubjects.has(rawSubject) ? rawSubject : null;

    if (nextFilter !== 'all') setFilter(nextFilter);
    if (nextSection !== null) setSection(nextSection);
    if (nextSubject !== null) setSubject(nextSubject);

    const rawQ = sp.get('q')?.trim() ?? '';
    if (/^\d+$/.test(rawQ)) {
      const targetIdx = Number(rawQ) - 1;
      const targetItem = items.find((it) => it.itemIndex === targetIdx);
      if (targetItem) {
        const effectiveSection = nextSection !== null && targetItem.sectionIndex === nextSection ? nextSection : null;
        const effectiveSubject = nextSubject !== null && targetItem.subject === nextSubject ? nextSubject : null;
        const effectiveFilter = matchesOutcomeFilter(targetItem, nextFilter) ? nextFilter : 'all';
        if (effectiveSection !== nextSection) setSection(effectiveSection);
        if (effectiveSubject !== nextSubject) setSubject(effectiveSubject);
        if (effectiveFilter !== nextFilter) setFilter(effectiveFilter);
        const list = items.filter(
          (it) =>
            (effectiveSection === null || it.sectionIndex === effectiveSection) &&
            (effectiveSubject === null || it.subject === effectiveSubject) &&
            matchesOutcomeFilter(it, effectiveFilter),
        );
        const pos = list.findIndex((it) => it.itemIndex === targetIdx);
        if (pos >= REVIEW_PAGE_SIZE) {
          setVisibleLimit(Math.ceil((pos + 1) / REVIEW_PAGE_SIZE) * REVIEW_PAGE_SIZE);
        }
        pendingJumpRef.current = targetIdx;
        setActiveItemIndex(targetIdx);
      }
    }
    hydratedUrlRef.current = true;
  }, [items, sectionOptions, allSubjects]);

  // Persist active filter state and jump target in URL query parameters.
  useEffect(() => {
    if (!hydratedUrlRef.current || typeof window === 'undefined') return;
    if (typeof window.history?.replaceState !== 'function') return;
    const pathname = window.location?.pathname;
    if (!pathname) return;
    const hash = window.location?.hash ?? '';
    const query = buildMockReviewQuery({
      filter,
      sectionIndex: section,
      subject,
      q: activeItemIndex !== null ? activeItemIndex + 1 : null,
    });
    const nextUrl = query ? `${pathname}?${query}${hash}` : `${pathname}${hash}`;
    const currentUrl = `${pathname}${window.location?.search ?? ''}${hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [filter, section, subject, activeItemIndex]);

  const sectionScopedItems = useMemo(
    () => (section === null ? items : items.filter((it) => it.sectionIndex === section)),
    [items, section],
  );

  const subjectOptions = useMemo(() => {
    const map = new Map<string, {subject: string; total: number; wrong: number}>();
    for (const it of sectionScopedItems) {
      const existing = map.get(it.subject);
      if (existing) {
        existing.total += 1;
        if (it.outcome === 'wrong') existing.wrong += 1;
      } else {
        map.set(it.subject, {
          subject: it.subject,
          total: 1,
          wrong: it.outcome === 'wrong' ? 1 : 0,
        });
      }
    }
    if (subject !== null && !map.has(subject)) {
      map.set(subject, {subject, total: 0, wrong: 0});
    }
    return [...map.values()].sort((a, b) => b.wrong - a.wrong || a.subject.localeCompare(b.subject));
  }, [sectionScopedItems, subject]);

  const scopeItems = useMemo(
    () => (subject === null ? sectionScopedItems : sectionScopedItems.filter((it) => it.subject === subject)),
    [sectionScopedItems, subject],
  );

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
    for (const it of scopeItems) {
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
    return {all: scopeItems.length, wrong, skipped, marked, correct, sureMisses, slow, rushedWrong, needsReview, changed};
  }, [scopeItems]);

  const visible = useMemo(
    () => (filter === 'all' ? scopeItems : scopeItems.filter((it) => matchesOutcomeFilter(it, filter))),
    [filter, scopeItems],
  );

  const shown = useMemo(() => visible.slice(0, visibleLimit), [visible, visibleLimit]);

  const paletteItems = useMemo(
    () => [...sectionScopedItems].sort((a, b) => a.itemIndex - b.itemIndex),
    [sectionScopedItems],
  );

  const matchingItemIndices = useMemo(
    () => new Set(visible.map((it) => it.itemIndex)),
    [visible],
  );

  useEffect(() => {
    cardRefs.current.length = shown.length;
  }, [shown.length]);

  // Execute pending direct jump after slice expansion / filter updates mount the target card.
  useEffect(() => {
    const targetIdx = pendingJumpRef.current;
    if (targetIdx === null) return;
    const pos = shown.findIndex((it) => it.itemIndex === targetIdx);
    if (pos === -1) return;
    const card = cardRefs.current[pos];
    if (!card) return;
    pendingJumpRef.current = null;
    card.focus({preventScroll: true});
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView?.({block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth'});
    const targetItem = shown[pos];
    announcePolite(`Jumped to Q${targetItem.itemIndex + 1}, ${targetItem.subject}.`);
  }, [shown, activeItemIndex, announcePolite]);

  // Focus mobile jump input when opened via the G shortcut on mobile viewports.
  useEffect(() => {
    if (!paletteSheetOpen || !pendingMobileJumpFocusRef.current) return;
    pendingMobileJumpFocusRef.current = false;
    mobileJumpInputRef.current?.focus();
    mobileJumpInputRef.current?.select?.();
  }, [paletteSheetOpen]);

  const jumpToQuestion = useCallback(
    (targetItemIndex: number) => {
      const targetItem = items.find((it) => it.itemIndex === targetItemIndex);
      if (!targetItem) {
        announcePolite(`Question Q${targetItemIndex + 1} is not in this mock.`);
        return;
      }
      const nextSection = section !== null && targetItem.sectionIndex !== section ? null : section;
      const nextSubject = subject !== null && targetItem.subject !== subject ? null : subject;
      const nextFilter: ReviewFilter = matchesOutcomeFilter(targetItem, filter) ? filter : 'all';

      const nextVisible = items.filter(
        (it) =>
          (nextSection === null || it.sectionIndex === nextSection) &&
          (nextSubject === null || it.subject === nextSubject) &&
          matchesOutcomeFilter(it, nextFilter),
      );
      const pos = nextVisible.findIndex((it) => it.itemIndex === targetItemIndex);

      if (nextSection !== section) setSection(nextSection);
      if (nextSubject !== subject) setSubject(nextSubject);
      if (nextFilter !== filter) setFilter(nextFilter);
      if (pos >= visibleLimit) {
        setVisibleLimit(Math.ceil((pos + 1) / REVIEW_PAGE_SIZE) * REVIEW_PAGE_SIZE);
      }

      pendingJumpRef.current = targetItemIndex;
      setActiveItemIndex(targetItemIndex);
      setPaletteSheetOpen(false);
    },
    [items, section, subject, filter, visibleLimit, announcePolite],
  );

  useEffect(() => {
    if (!shortcutsEnabled) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (hasOpenModal() || isReadingPopoverFocused(event.target)) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (isEditableOrFormTarget(target) || isExamToolTarget(target)) return;

      const lower = event.key.toLowerCase();
      if (lower === 'g') {
        event.preventDefault();
        const isDesktop =
          typeof window.matchMedia === 'function' ? window.matchMedia('(min-width: 960px)').matches : true;
        if (isDesktop && desktopJumpInputRef.current) {
          desktopJumpInputRef.current.focus();
          desktopJumpInputRef.current.select?.();
        } else {
          pendingMobileJumpFocusRef.current = true;
          setPaletteSheetOpen(true);
        }
        return;
      }

      if (shown.length === 0) return;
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
      nextCard.scrollIntoView?.({block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth'});
      setActiveItemIndex(shown[nextIdx].itemIndex);
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsEnabled, shown]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    if (visible.length === 0) {
      announcePolite('No questions match this filter.');
    } else {
      announcePolite(`Showing ${visible.length} ${visible.length === 1 ? 'question' : 'questions'}.`);
    }
  }, [filter, section, subject, visible.length, announcePolite]);

  const practiceAction = useMemo(
    () => (visible.length > 0 ? resolveReviewPracticeAction(filter, counts, {subject, sectionIndex: section}) : null),
    [filter, counts, visible.length, subject, section],
  );

  const practiceHref = useMemo(
    () =>
      practiceAction
        ? buildMockPracticeHref({
            sessionId,
            scope: practiceAction.scope,
            filter,
            sectionIndex: section,
            subject,
            q: activeItemIndex !== null ? activeItemIndex + 1 : null,
          })
        : null,
    [practiceAction, sessionId, filter, section, subject, activeItemIndex],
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

  const hasActiveFilters = filter !== 'all' || section !== null || subject !== null;
  const scopePrefixParts = [
    section !== null ? `Section ${section + 1}` : null,
    subject,
  ].filter(Boolean);

  function clearFilters() {
    hasInteractedRef.current = true;
    setFilter('all');
    setSection(null);
    setSubject(null);
    setVisibleLimit(REVIEW_PAGE_SIZE);
  }

  return (
    <div className="mp-mock-shell">
      <div className="mp-mock-shell__main">
        <p className="ui-small student-muted ui-num">
          {scopePrefixParts.length > 0 ? `${scopePrefixParts.join(' · ')} · ` : ''}
          {counts.all} {counts.all === 1 ? 'question' : 'questions'} · {counts.wrong} wrong, {counts.skipped} skipped, {counts.correct} correct
          {counts.sureMisses > 0 ? ` · ${counts.sureMisses} Sure misses shown first` : ''}.
        </p>

        <div className="mp-review-filters">
          <div className="mp-review-filters__chips" role="group" aria-label="Filter review questions">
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

          <div className="mp-review-filters__controls">
            <SelectField
              label="Filter by section"
              hideLabel
              aria-label="Filter by section"
              className="ui-num"
              value={section === null ? '' : String(section)}
              onChange={(e) => {
                hasInteractedRef.current = true;
                const val = e.target.value;
                setSection(val === '' ? null : Number(val));
                setVisibleLimit(REVIEW_PAGE_SIZE);
              }}
            >
              <option value="">Section: All sections</option>
              {sectionOptions.map((sec) => (
                <option key={sec.sectionIndex} value={String(sec.sectionIndex)}>
                  Section {sec.sectionIndex + 1} (Q{sec.minQ}–Q{sec.maxQ})
                </option>
              ))}
            </SelectField>

            <SelectField
              label="Filter by subject"
              hideLabel
              aria-label="Filter by subject"
              className="ui-num"
              value={subject ?? ''}
              onChange={(e) => {
                hasInteractedRef.current = true;
                const val = e.target.value;
                setSubject(val === '' ? null : val);
                setVisibleLimit(REVIEW_PAGE_SIZE);
              }}
            >
              <option value="">
                Subject: All subjects ({sectionScopedItems.length})
              </option>
              {subjectOptions.map((opt) => (
                <option key={opt.subject} value={opt.subject}>
                  {opt.subject} ({opt.wrong} wrong / {opt.total})
                </option>
              ))}
            </SelectField>

            {hasActiveFilters ? (
              <Button
                variant="ghost"
                onClick={clearFilters}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>

        {practiceAction && practiceHref ? (
          <div className="mp-review-cta ui-print-hide">
            <LinkButton
              href={practiceHref}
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
                className="ui-print-hide"
                onClick={() => setVisibleLimit((prev) => prev + REVIEW_PAGE_SIZE)}
              >
                Show more
              </Button>
            ) : null}
          </>
        )}

        <LinkButton href="/mock" variant="secondary" className="ui-print-hide">Back to Timed mock</LinkButton>

        <div className="mp-review-mobile-bar">
          <Button
            variant="secondary"
            className="ui-num"
            onClick={() => setPaletteSheetOpen(true)}
          >
            <LayoutGrid size={16} aria-hidden="true" />
            <span>Jump to Q# · {visible.length} matching</span>
          </Button>
        </div>
      </div>

      <aside className="ui-card student-section mp-mock-shell__rail mp-review-rail ui-print-hide" aria-label="Question palette">
        <ReviewPalette
          items={paletteItems}
          matchingItemIndices={matchingItemIndices}
          activeItemIndex={activeItemIndex}
          maxQuestionNumber={maxQuestionNumber}
          onJump={jumpToQuestion}
          jumpInputRef={desktopJumpInputRef}
        />
      </aside>

      <Sheet
        open={paletteSheetOpen}
        onClose={() => setPaletteSheetOpen(false)}
        title={`Question palette · ${visible.length} matching`}
      >
        <ReviewPalette
          items={paletteItems}
          matchingItemIndices={matchingItemIndices}
          activeItemIndex={activeItemIndex}
          maxQuestionNumber={maxQuestionNumber}
          onJump={jumpToQuestion}
          jumpInputRef={mobileJumpInputRef}
          showHeading={false}
        />
      </Sheet>
    </div>
  );
}
