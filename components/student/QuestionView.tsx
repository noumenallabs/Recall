import {useEffect, useId, useRef, useState, type KeyboardEvent, type Ref} from 'react';
import dynamic from 'next/dynamic';
import {ChevronRight, Layers} from 'lucide-react';
import {BookmarkButton} from '../ui/BookmarkButton';
import {ConfidenceStrip} from '../ui/ConfidenceStrip';
import {OptionButton} from '../ui/OptionButton';
import {useAnnouncer} from '../ui/LiveRegion';
import type {Confidence, ConfidencePreview} from '../ui/ConfidenceStrip';
import type {OptionState} from '../ui/OptionButton';
import type {Graded} from '../../lib/traps';
import type {BookmarkTag} from '../../lib/bookmark-tags';
import {formatPaceBadge, getTargetSeconds} from '../../lib/pacing';
import type {TextRange} from '../../lib/question-tools';
import {formatDay} from './format';
import {ConceptSummaryCard} from './ConceptSummaryCard';
import {HighlightableStem} from './HighlightableStem';
import {LazyPanelBoundary, preloadWhenOnline} from './LazyPanelBoundary';
import {QuestionNotePreview} from './QuestionNotePreview';
import type {HighlightSyncStatus} from './useQuestionHighlights';

const loadShareBar = () =>
  import('../ui/ShareBar').then((mod) => mod.ShareBar);

const loadBookmarkTagBar = () =>
  import('./BookmarkTagBar').then((mod) => mod.BookmarkTagBar);

const loadQuestionIssueForm = () =>
  import('./QuestionIssueForm').then((mod) => mod.QuestionIssueForm);

const loadQuestionNoteEditor = () =>
  import('./QuestionNoteEditor').then((mod) => mod.QuestionNoteEditor);

const loadFlashcardComposer = () =>
  import('./FlashcardComposer').then((mod) => mod.FlashcardComposer);

const PanelLoading = () => (
  <p className="ui-small student-muted">
    Loading…
  </p>
);

const ShareBar = dynamic(loadShareBar, {ssr: false});
const BookmarkTagBar = dynamic(loadBookmarkTagBar, {ssr: false});
const QuestionIssueForm = dynamic(loadQuestionIssueForm, {ssr: false, loading: PanelLoading});
const QuestionNoteEditor = dynamic(loadQuestionNoteEditor, {ssr: false, loading: PanelLoading});
const FlashcardComposer = dynamic(loadFlashcardComposer, {ssr: false, loading: PanelLoading});

type GradeFeedback = Graded & {
  versionId?: string;
  dueOn?: string | null;
  answerIndices?: readonly number[];
  sources?: ReadonlyArray<{label: string; url: string}>;
};

type QuestionViewProps = {
  stem: string;
  options: string[];
  /** Number/null remains supported for legacy single-answer callers. */
  selected: number | readonly number[] | null;
  onSelect: (index: number) => void;
  eliminated?: readonly number[];
  onToggleEliminate?: (index: number) => void;
  highlights?: readonly TextRange[];
  onChangeHighlights?: (next: TextRange[]) => void;
  rationaleHighlights?: Readonly<Record<string, readonly TextRange[]>>;
  onChangeRationaleHighlights?: (optionIndex: number, next: TextRange[]) => void;
  highlightSyncStatus?: HighlightSyncStatus;
  onAddToNote?: (selectedText: string) => void;
  noteCaptureNotice?: string | null;
  multiple?: boolean;
  stemRef?: Ref<HTMLHeadingElement>;
  stemLabel?: string;
  itemId?: string;
  versionId?: string;
  subject?: string | null;
  contextTitle?: string | null;
  reviewBasis?: 'ai' | 'clinician' | null;
  reviewedAt?: string | null;
  askConfidence: boolean;
  confidence: Confidence | null;
  onConfidence: (value: Confidence) => void;
  /** Interval preview (days) per confidence choice before grading. */
  intervalPreview?: ConfidencePreview | null;
  /** When true, hides schedule interval previews and next-review badges. */
  cramMode?: boolean;
  /** Shows keyboard shortcut badges and sets aria-keyshortcuts. */
  showShortcuts?: boolean;
  /** Exam marking scheme for negative-mark callout on Sure-but-wrong. */
  exam?: 'neetpg' | 'inicet';
  /** Bookmark state on reveal (Phase 2 D5). */
  saved?: boolean;
  onToggleSave?: () => void;
  saveBusy?: boolean;
  saveError?: string | null;
  bookmarkTags?: readonly BookmarkTag[];
  assignedTags?: readonly string[];
  tagBusyByKey?: Readonly<Record<string, boolean>>;
  tagError?: string | null;
  onToggleTag?: (tagKey: string) => Promise<boolean>;
  onCreateTag?: (label: string) => Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}>;
  /** Sync badge for offline-queued vs saved answers (Phase 1 §4.11). */
  syncState?: 'saved' | 'local' | null;
  /** Final active question time in ms for the reveal pace badge. */
  elapsedMs?: number | null;
  /** Set after the answer is checked. Shows the verdict and the rationales. */
  reveal: GradeFeedback | null;
  preview?: boolean;
  /** When true, QuizFlow renders the sticky-bar Sources / Report controls and toggles open panels via props. */
  externalMetaControls?: boolean;
  sourcesOpen?: boolean;
  reportOpen?: boolean;
  noteOpen?: boolean;
  note?: string | null;
  noteBusy?: boolean;
  noteError?: string | null;
  onToggleNote?: () => void;
  onSaveNote?: (text: string) => Promise<boolean> | boolean;
};

const CONFIDENCE_WORD: Record<Confidence, string> = {sure: 'sure', unsure: 'unsure', guess: 'guessing'};

function verdictParts(
  correct: boolean,
  askConfidence: boolean,
  confidence: Confidence | null,
  exam: 'neetpg' | 'inicet' = 'neetpg',
): {
  heading: string;
  meta: string | null;
  lossNote: string | null;
  tone: 'blue' | 'pen';
} {
  if (correct) {
    if (askConfidence && confidence === 'guess') {
      return {
        heading: 'Guessed right: this comes back tomorrow.',
        meta: null,
        lossNote: null,
        tone: 'blue',
      };
    }
    if (askConfidence && confidence === 'sure') {
      return {
        heading: 'Sure and right.',
        meta: null,
        lossNote: null,
        tone: 'blue',
      };
    }
    return {
      heading: 'Right.',
      meta: askConfidence && confidence ? `You were ${CONFIDENCE_WORD[confidence]}.` : null,
      lossNote: null,
      tone: 'blue',
    };
  }
  if (askConfidence && confidence === 'sure') {
    const loss = exam === 'inicet' ? '−⅓ mark in INI-CET' : '−1 mark in NEET-PG';
    return {
      heading: 'Sure, but wrong',
      meta: 'That makes it a trap. It comes back tomorrow.',
      lossNote: loss,
      tone: 'pen',
    };
  }
  return {
    heading: 'Wrong.',
    meta: askConfidence && confidence ? `You were ${CONFIDENCE_WORD[confidence]}.` : null,
    lossNote: null,
    tone: 'pen',
  };
}

const letter = (index: number) => String.fromCharCode(65 + index);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const localDate = (date?: string | null) =>
  date && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(date) ? date.slice(0, 10) : null;

/** Strip repetitive lead-ins like "Correct." or "B is correct." from rationales. */
function cleanRationale(text: string): string {
  return text.replace(/^(?:(?:Option\s+)?[A-H]\s+is\s+correct\.?\s*|Correct\.?\s*)/i, '').trim() || text;
}

function joinLetters(indices: number[]): string {
  const letters = indices.map(letter);
  if (letters.length <= 1) return letters.join('');
  if (letters.length === 2) return `${letters[0]} and ${letters[1]}`;
  return `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`;
}

function optionState(
  index: number,
  selected: readonly number[],
  eliminated: readonly number[],
  answer: readonly number[],
  revealed: boolean,
): OptionState {
  if (revealed) {
    if (answer.includes(index)) return 'correct';
    if (selected.includes(index)) return 'wrong';
    return 'dimmed';
  }
  if (selected.includes(index)) return 'selected';
  if (eliminated.includes(index)) return 'eliminated';
  return 'idle';
}

export function reviewSources(raw?: GradeFeedback['sources']) {
  return (raw ?? []).filter((source) => {
    try {
      const url = new URL(source.url);
      return Boolean(source.label.trim()) && url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  });
}

/** The same presentation for baseline, daily practice and trap study. No key is shown until graded. */
export function QuestionView({
  stem,
  options,
  selected,
  onSelect,
  eliminated = [],
  onToggleEliminate,
  highlights = [],
  onChangeHighlights,
  rationaleHighlights,
  onChangeRationaleHighlights,
  highlightSyncStatus = 'idle',
  onAddToNote,
  noteCaptureNotice = null,
  multiple = false,
  stemRef,
  stemLabel,
  itemId,
  versionId,
  subject = null,
  contextTitle = null,
  reviewBasis,
  reviewedAt,
  askConfidence,
  confidence,
  onConfidence,
  intervalPreview = null,
  cramMode = false,
  showShortcuts = false,
  exam = 'neetpg',
  saved = false,
  onToggleSave,
  saveBusy = false,
  saveError = null,
  bookmarkTags = [],
  assignedTags = [],
  tagBusyByKey,
  tagError = null,
  onToggleTag,
  onCreateTag,
  syncState = null,
  elapsedMs = null,
  reveal,
  preview = false,
  externalMetaControls = false,
  sourcesOpen = false,
  reportOpen = false,
  noteOpen = false,
  note = null,
  noteBusy = false,
  noteError = null,
  onToggleNote,
  onSaveNote,
}: QuestionViewProps) {
  const promptId = useId();
  const {announcePolite} = useAnnouncer();
  const [othersOpen, setOthersOpen] = useState(false);
  const [flashcardOpen, setFlashcardOpen] = useState(false);
  const [flashcardDraft, setFlashcardDraft] = useState<{
    front: string;
    back: string;
    cardType: 'basic' | 'cloze';
    seq: number;
  }>({front: '', back: '', cardType: 'cloze', seq: 0});
  const [localCardCount, setLocalCardCount] = useState(0);
  const announcedRevealRef = useRef<GradeFeedback | null>(null);

  // Reset disclosure and inline flashcard composer when question changes
  useEffect(() => {
    setOthersOpen(false);
    setFlashcardOpen(false);
  }, [stem, reveal === null]);

  useEffect(() => {
    setLocalCardCount(reveal?.flashcardCount ?? 0);
  }, [itemId, reveal?.flashcardCount]);

  const chosen = typeof selected === 'number' ? [selected] : selected ?? [];
  const answer = reveal
    ? (reveal.answerIndices ?? (typeof reveal.answerIndex === 'number' ? [reveal.answerIndex] : []))
        .filter((index) => reveal.options[index] != null)
    : [];
  const chosenWrong = reveal
    ? chosen.filter((index) => !answer.includes(index) && reveal.options[index] != null)
    : [];
  const otherDistractors = reveal
    ? reveal.options
        .map((_, index) => index)
        .filter((index) => !answer.includes(index) && !chosenWrong.includes(index))
    : [];

  const showConfidence = askConfidence && reveal === null;
  const confidenceReady = showConfidence && chosen.length > 0;
  const sources = reviewSources(reveal?.sources);
  const due = cramMode ? null : localDate(reveal?.dueOn);
  const reviewed = localDate(reviewedAt);
  const shownVersion = reveal?.versionId ?? versionId;
  const confidenceRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const chosenKey = chosen.join(',');
  const activeRadioIndex = !multiple && chosen.length > 0 ? chosen[0] : 0;

  function onOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (multiple || reveal !== null || options.length === 0) return;
    let next: number | null = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % options.length;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + options.length) % options.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    if (next === null) return;
    event.preventDefault();
    onSelect(next);
    optionRefs.current[next]?.focus();
  }

  useEffect(() => {
    if (!confidenceReady) return;
    const row = confidenceRef.current;
    if (!row) return;
    const barTop = document.querySelector('.student-sticky')?.getBoundingClientRect().top ?? window.innerHeight;
    if (row.getBoundingClientRect().bottom > barTop - 8) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      row.scrollIntoView({block: 'end', behavior: smooth ? 'smooth' : 'auto'});
    }
  }, [confidenceReady, chosenKey]);

  const verdict = reveal ? verdictParts(reveal.correct, askConfidence, confidence, exam) : null;
  const answerLetters = answer.map(letter).join(', ');
  const chosenLetters = chosen.length > 0 ? chosen.map(letter).join(', ') : 'none';
  const verdictAnnouncement =
    reveal && verdict
      ? [
          verdict.heading,
          verdict.lossNote ? `${verdict.lossNote}.` : '',
          verdict.meta ?? '',
          reveal.correct
            ? `Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answerLetters}.`
            : `${multiple ? 'Your choices' : 'Your answer'}: ${chosenLetters}. Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answerLetters}.`,
        ]
          .filter(Boolean)
          .join(' ')
      : null;

  useEffect(() => {
    if (!reveal || !verdictAnnouncement) {
      announcedRevealRef.current = null;
      return;
    }
    if (announcedRevealRef.current === reveal) return;
    announcedRevealRef.current = reveal;
    announcePolite(verdictAnnouncement);
  }, [reveal, verdictAnnouncement, announcePolite]);

  const canReport = Boolean(
    reveal && itemId && versionId && uuid.test(itemId) && uuid.test(versionId) && reveal.versionId === versionId,
  );
  const optionShares = reveal?.optionShares && reveal.optionShares.attempts >= 50 ? reveal.optionShares : null;
  const shareByIndex = new Map((optionShares?.shares ?? []).map((s) => [s.optionIndex, s.pct]));
  const findings = reveal?.findings && reveal.findings.length > 0 ? reveal.findings : null;
  const paceBadge = reveal
    ? formatPaceBadge(elapsedMs, getTargetSeconds(exam), reveal.correct ? 'correct' : 'wrong')
    : null;

  useEffect(() => {
    if (!reveal) return;
    if (optionShares) preloadWhenOnline(loadShareBar);
    if (onToggleTag) preloadWhenOnline(loadBookmarkTagBar);
    if (!externalMetaControls && onSaveNote) preloadWhenOnline(loadQuestionNoteEditor);
    if (!externalMetaControls && canReport) preloadWhenOnline(loadQuestionIssueForm);
  }, [reveal, optionShares, onToggleTag, externalMetaControls, onSaveNote, canReport]);

  function openFlashcardFromSelection(selectedText: string) {
    const clean = selectedText.trim();
    if (!clean) return;
    setFlashcardDraft((prev) => ({
      front: clean,
      back: '',
      cardType: 'cloze',
      seq: prev.seq + 1,
    }));
    setFlashcardOpen(true);
  }

  function toggleFlashcardFromReveal() {
    if (flashcardOpen) {
      setFlashcardOpen(false);
      return;
    }
    const primaryAnswerIndex = answer[0];
    const primaryRationale =
      reveal && primaryAnswerIndex !== undefined && reveal.options[primaryAnswerIndex]?.rationale
        ? cleanRationale(reveal.options[primaryAnswerIndex].rationale)
        : '';
    const primaryAnswerText =
      primaryAnswerIndex !== undefined ? options[primaryAnswerIndex] ?? '' : '';
    const useCloze = primaryRationale.length > 0;
    setFlashcardDraft((prev) => ({
      front: useCloze ? primaryRationale : stem,
      back: primaryAnswerText,
      cardType: useCloze ? 'cloze' : 'basic',
      seq: prev.seq + 1,
    }));
    setFlashcardOpen(true);
  }

  return (
    <div className={`q2-question mp-quiz-split${reveal ? ' q2-question--revealed' : ''}`}>
      <div className="mp-quiz-split__left">
        {reveal && verdict ? (
          <div className="q2-verdict-wrap">
            <div className="mp-reveal-head">
              <p
                className="student-reveal__verdict q2-verdict"
                data-correct={reveal.correct}
                data-tone={verdict.tone}
                tabIndex={-1}
              >
                {verdict.heading}
                <span className="sr-only">
                  {verdict.lossNote ? ` ${verdict.lossNote}.` : ''}
                  {verdict.meta ? ` ${verdict.meta}` : ''}
                  {reveal.correct
                    ? ` Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`
                    : ` ${multiple ? 'Your choices' : 'Your answer'}: ${chosen.length > 0 ? chosen.map(letter).join(', ') : 'none'}. Correct ${answer.length > 1 ? 'answers' : 'answer'}: ${answer.map(letter).join(', ')}.`}
                </span>
              </p>
              <div className="student-actions-row">
                {paceBadge ? (
                  <span className="mp-review-badge q2-pace-badge ui-small ui-num" data-pace={paceBadge.pace}>
                    {paceBadge.label}
                  </span>
                ) : null}
                {syncState ? (
                  <span className="mp-sync-pill" data-state={syncState}>
                    {syncState === 'local' ? 'On this phone' : 'Synced'}
                  </span>
                ) : null}
                {onToggleSave ? (
                  <BookmarkButton
                    saved={saved}
                    busy={saveBusy}
                    itemLabel={stemLabel}
                    onClick={onToggleSave}
                  />
                ) : null}
              </div>
            </div>
            {verdict.lossNote ? <p className="mp-verdict-loss ui-num">{verdict.lossNote}</p> : null}
            {verdict.meta ? <p className="q2-verdict__meta">{verdict.meta}</p> : null}
            {saveError ? (
              <p className="mp-note-panel__error ui-small" role="alert">
                {saveError}
              </p>
            ) : null}
            {saved && onToggleTag ? (
              <LazyPanelBoundary label="Bookmark tags">
                <BookmarkTagBar
                  assignedTags={assignedTags}
                  availableTags={bookmarkTags}
                  busyTags={tagBusyByKey}
                  error={tagError}
                  onToggleTag={onToggleTag}
                  onCreateTag={onCreateTag}
                />
              </LazyPanelBoundary>
            ) : null}
          </div>
        ) : null}

        <HighlightableStem
          stem={stem}
          highlights={highlights}
          onChangeHighlights={onChangeHighlights}
          findings={reveal ? findings : null}
          interactive={Boolean(onChangeHighlights)}
          syncStatus={highlightSyncStatus}
          onAddToNote={reveal ? onAddToNote : undefined}
          onCreateFlashcard={reveal ? openFlashcardFromSelection : undefined}
          headingClassName="student-stem q2-stem"
          headingRef={stemRef}
          headingTabIndex={-1}
          stemLabel={stemLabel}
        />
        {findings ? (
          <p className="ui-small student-muted">Underlined: the findings that decide it.</p>
        ) : null}
      </div>

      <div className="mp-quiz-split__right">
        {multiple && !reveal ? <p className="ui-small student-question__prompt">Select all that apply.</p> : null}

        <div
          role={multiple ? 'group' : 'radiogroup'}
          aria-label={multiple ? 'Options, select all that apply' : 'Options'}
          className={`student-options q2-options${reveal ? ' q2-options--compact' : ''}`}
        >
          {options.map((option, index) => {
            const pct = shareByIndex.get(index);
            const isCorrectOpt = answer.includes(index);
            const isPickedOpt = chosen.includes(index);
            return (
              <div key={index} className="mp-option-wrap">
                <OptionButton
                  ref={(node) => { optionRefs.current[index] = node; }}
                  letter={letter(index)}
                  state={optionState(index, chosen, eliminated, answer, reveal !== null)}
                  onToggleEliminate={reveal === null && onToggleEliminate ? () => onToggleEliminate(index) : undefined}
                  ringedWrong={reveal !== null && !reveal.correct && confidence === 'sure'}
                  compact={reveal !== null}
                  disabled={reveal !== null}
                  aria-keyshortcuts={showShortcuts && !reveal ? letter(index) : undefined}
                  onClick={() => onSelect(index)}
                  onKeyDown={(event) => onOptionKeyDown(event, index)}
                  role={multiple ? 'checkbox' : 'radio'}
                  aria-checked={isPickedOpt}
                  tabIndex={multiple || reveal !== null ? 0 : index === activeRadioIndex ? 0 : -1}
                >
                  {option}
                </OptionButton>
                {optionShares && pct !== undefined ? (
                  <LazyPanelBoundary silent>
                    <ShareBar
                      percent={pct}
                      isCorrect={isCorrectOpt}
                      isPicked={isPickedOpt && !isCorrectOpt}
                      label={`${pct}% picked option ${letter(index)}`}
                    />
                  </LazyPanelBoundary>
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

        {showConfidence ? (
          <div ref={confidenceRef} className="q2-confidence-wrap student-question__confidence">
            <p className="q2-confidence__label" id={promptId}>
              How sure are you?
              {confidenceReady ? null : <span className="q2-confidence__wait"> Pick an answer first.</span>}
            </p>
            <ConfidenceStrip
              label="How sure are you?"
              labelId={promptId}
              value={confidence}
              onChange={onConfidence}
              disabled={!confidenceReady}
              preview={intervalPreview}
              showShortcuts={showShortcuts}
            />
          </div>
        ) : null}

        {reveal ? (
          <div className="q2-reveal">
            <section className="q2-why-list" aria-label="Explanation">
              {answer.map((index) => (
                <section key={`ok-${index}`} className="q2-why q2-why--ok">
                  <HighlightableStem
                    variant="rationale"
                    prefix={<strong>Why {letter(index)}.</strong>}
                    stem={cleanRationale(reveal.options[index].rationale)}
                    highlights={rationaleHighlights?.[String(index)]}
                    onChangeHighlights={
                      onChangeRationaleHighlights
                        ? (next) => onChangeRationaleHighlights(index, next)
                        : undefined
                    }
                    interactive={Boolean(onChangeRationaleHighlights)}
                    toolbarLabel={`Explanation highlight tools for option ${letter(index)}`}
                    onAddToNote={onAddToNote}
                    onCreateFlashcard={openFlashcardFromSelection}
                  />
                </section>
              ))}

              {chosenWrong.map((index) => (
                <section key={`wrong-${index}`} className="q2-why q2-why--wrong">
                  <HighlightableStem
                    variant="rationale"
                    prefix={<strong>Why not {letter(index)}.</strong>}
                    stem={reveal.options[index].rationale}
                    highlights={rationaleHighlights?.[String(index)]}
                    onChangeHighlights={
                      onChangeRationaleHighlights
                        ? (next) => onChangeRationaleHighlights(index, next)
                        : undefined
                    }
                    interactive={Boolean(onChangeRationaleHighlights)}
                    toolbarLabel={`Explanation highlight tools for option ${letter(index)}`}
                    onAddToNote={onAddToNote}
                    onCreateFlashcard={openFlashcardFromSelection}
                  />
                </section>
              ))}

              {otherDistractors.length > 0 ? (
                <div className="q2-others">
                  <button
                    type="button"
                    className="q2-others__toggle"
                    aria-expanded={othersOpen}
                    onClick={() => setOthersOpen((v) => !v)}
                  >
                    <ChevronRight
                      size={15}
                      className={`q2-others__chev${othersOpen ? ' q2-others__chev--open' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Why not {joinLetters(otherDistractors)}</span>
                  </button>
                  {othersOpen ? (
                    <div className="q2-others__list">
                      {otherDistractors.map((index) => (
                        <section key={`other-${index}`} className="q2-why q2-why--other">
                          <HighlightableStem
                            variant="rationale"
                            prefix={<strong>Why not {letter(index)}.</strong>}
                            stem={reveal.options[index].rationale}
                            highlights={rationaleHighlights?.[String(index)]}
                            onChangeHighlights={
                              onChangeRationaleHighlights
                                ? (next) => onChangeRationaleHighlights(index, next)
                                : undefined
                            }
                            interactive={Boolean(onChangeRationaleHighlights)}
                            toolbarLabel={`Explanation highlight tools for option ${letter(index)}`}
                            onAddToNote={onAddToNote}
                            onCreateFlashcard={openFlashcardFromSelection}
                          />
                        </section>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>

            <ConceptSummaryCard
              summary={reveal.conceptSummary}
              conceptId={reveal.conceptId}
              preview={preview}
            />

            <div className="fc-reveal-bar">
              <button
                type="button"
                className="mp-note-btn fc-trigger-btn"
                aria-expanded={flashcardOpen}
                onClick={toggleFlashcardFromReveal}
              >
                <Layers size={15} strokeWidth={1.7} aria-hidden="true" />
                <span>Create flashcard</span>
                {localCardCount > 0 ? (
                  <span className="fc-count-badge ui-num">
                    {localCardCount} {localCardCount === 1 ? 'card' : 'cards'}
                  </span>
                ) : null}
              </button>
            </div>

            {flashcardOpen ? (
              <LazyPanelBoundary label="Flashcard composer">
                <FlashcardComposer
                  key={`${itemId ?? stem}-${flashcardDraft.seq}`}
                  initialFront={flashcardDraft.front}
                  initialBack={flashcardDraft.back}
                  initialCardType={flashcardDraft.cardType}
                  sourceItemId={itemId ?? null}
                  sourceSubject={subject}
                  sourceTitle={contextTitle}
                  onSaved={() => {
                    setLocalCardCount((count) => count + 1);
                    setFlashcardOpen(false);
                  }}
                  onClose={() => setFlashcardOpen(false)}
                />
              </LazyPanelBoundary>
            ) : null}

            {!externalMetaControls && noteOpen && onSaveNote ? (
              <LazyPanelBoundary label="Personal note">
                <QuestionNoteEditor
                  key={itemId ?? stem}
                  note={note}
                  busy={noteBusy}
                  error={noteError}
                  externalStatus={noteCaptureNotice}
                  onSave={onSaveNote}
                  onClose={onToggleNote}
                />
              </LazyPanelBoundary>
            ) : note ? (
              <QuestionNotePreview note={note} onEdit={onToggleNote} />
            ) : null}
            {noteCaptureNotice && !noteOpen ? (
              <p className="mp-note-capture-notice">
                {noteCaptureNotice}
              </p>
            ) : null}

            {!externalMetaControls ? (
              <>
                {due ? (
                  <p className="student-question__due">
                    Review again <time dateTime={due}>{formatDay(due)}</time>.
                  </p>
                ) : null}
                <details className="student-review-details">
                  <summary>Sources</summary>
                  <SourcesList
                    reviewBasis={reviewBasis}
                    reviewed={reviewed}
                    shownVersion={shownVersion}
                    sources={sources}
                  />
                </details>
                {canReport && itemId && versionId ? (
                  <LazyPanelBoundary label="Issue report form">
                    <QuestionIssueForm key={versionId} itemId={itemId} versionId={versionId} />
                  </LazyPanelBoundary>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function SourcesList({
  reviewBasis,
  reviewed,
  shownVersion,
  sources,
}: {
  reviewBasis?: 'ai' | 'clinician' | null;
  reviewed: string | null;
  shownVersion?: string;
  sources: ReadonlyArray<{label: string; url: string}>;
}) {
  const {announcePolite} = useAnnouncer();
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCopyState('idle');
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [shownVersion]);

  async function copyReferenceId() {
    if (!shownVersion) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(shownVersion);
      setCopyState('copied');
      announcePolite('Copied');
    } catch {
      setCopyState('failed');
      announcePolite('Could not copy');
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopyState('idle');
      timerRef.current = null;
    }, 2000);
  }

  return (
    <div className="q2-sources">
      <dl className="q2-sources-dl">
        <div>
          <dt>Review</dt>
          <dd>
            {reviewBasis === 'ai'
              ? 'An AI review checked the key and explanations. Clinicians did not sign off.'
              : reviewBasis === 'clinician'
                ? 'Checked and signed off by clinicians.'
                : 'Review details are not shown for this item.'}
          </dd>
        </div>
        {reviewed ? (
          <div>
            <dt>Reviewed</dt>
            <dd><time dateTime={reviewed}>{formatDay(reviewed)}</time></dd>
          </div>
        ) : null}
        <div>
          <dt>Public source links</dt>
          <dd>
            {sources.length > 0 ? (
              <ul>
                {sources.map(({label, url}, index) => (
                  <li key={index}>
                    <a href={url} target="_blank" rel="noopener noreferrer">{label}</a>
                  </li>
                ))}
              </ul>
            ) : (
              'No public source links are available for this question.'
            )}
          </dd>
        </div>
      </dl>
      {shownVersion ? (
        <details className="q2-support-details">
          <summary className="q2-support-details__summary">Support details</summary>
          <div className="q2-support-details__body">
            <span className="q2-support-details__label">Reference ID</span>
            <code className="q2-support-details__id">{shownVersion}</code>
            <div className="q2-support-details__actions">
              <button
                type="button"
                className="q2-support-details__copy"
                onClick={() => void copyReferenceId()}
              >
                Copy reference ID
              </button>
              <span className="q2-support-details__feedback">
                {copyState === 'copied'
                  ? 'Copied'
                  : copyState === 'failed'
                    ? 'Could not copy'
                    : ''}
              </span>
            </div>
          </div>
        </details>
      ) : null}
    </div>
  );
}
