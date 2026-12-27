'use client';

import {memo, useEffect, useMemo, useRef, useState} from 'react';
import {Chip} from '../ui/Chip';
import {Button, LinkButton} from '../ui/Button';
import {OptionButton} from '../ui/OptionButton';
import {useAnnouncer} from '../ui/LiveRegion';
import {Bookmark, StickyNote} from 'lucide-react';
import {previewActions, realActions, type StudentActions} from './actions';
import {QuestionIssueForm} from './QuestionIssueForm';
import {QuestionNoteEditor, QuestionNotePreview} from './QuestionNoteEditor';
import type {MockReviewItem} from '../../lib/traps';
import {NEET_PG_TARGET_SEC, classifyPace, formatQuestionDuration} from '../../lib/pacing';

type ReviewFilter = 'all' | 'wrong' | 'skipped' | 'marked' | 'correct' | 'slow' | 'rushed_wrong';
type MockReviewActions = Pick<StudentActions, 'toggleSavedItemAction' | 'saveQuestionNoteAction'>;

export const REVIEW_PAGE_SIZE = 25;

const letter = (i: number) => String.fromCharCode(65 + i);
const CONFIDENCE: Record<'sure' | 'unsure' | 'guess', string> = {sure: 'Sure', unsure: 'Unsure', guess: 'Guess'};
const OUTCOME_LABEL: Record<MockReviewItem['outcome'], string> = {
  wrong: 'Wrong',
  skipped: 'Skipped',
  correct: 'Correct',
};

function itemPace(it: MockReviewItem) {
  return classifyPace(it.elapsedMs, it.targetSeconds ?? NEET_PG_TARGET_SEC, it.outcome);
}

export const MockReviewCard = memo(function MockReviewCard({
  item: it,
  actions,
  preview,
}: {
  item: MockReviewItem;
  actions: MockReviewActions;
  preview: boolean;
}) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [isSaved, setIsSaved] = useState<boolean>(() => Boolean(it.saved));
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [noteText, setNoteText] = useState<string | null>(() => it.note ?? null);
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  const pace = itemPace(it);
  const hasTime = typeof it.elapsedMs === 'number' && Number.isFinite(it.elapsedMs);
  const durationText = hasTime ? formatQuestionDuration(it.elapsedMs) : null;
  const paceSuffix =
    pace === 'overtime' ? ' · Slow' : pace === 'rushed_wrong' ? ' · Rushed' : '';

  async function handleToggleSave() {
    if (saveBusy) return;
    setSaveError(null);
    if (preview) {
      const next = !isSaved;
      setIsSaved(next);
      announcePolite(next ? 'Question saved.' : 'Removed from saved.');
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
      setIsSaved(r.data.saved);
      announcePolite(r.data.saved ? 'Question saved.' : 'Removed from saved.');
    } finally {
      setSaveBusy(false);
    }
  }

  function handleToggleNote() {
    setIsNoteOpen((prev) => !prev);
    setNoteError(null);
  }

  async function handleSaveNote(text: string): Promise<boolean> {
    if (noteBusy) return false;
    const trimmed = text.trim();
    setNoteError(null);
    if (preview) {
      setNoteText(trimmed || null);
      return true;
    }
    setNoteBusy(true);
    try {
      const r = await actions.saveQuestionNoteAction(it.itemId, trimmed);
      if (!r.ok) {
        setNoteError(r.message);
        return false;
      }
      setNoteText(r.data.note);
      return true;
    } finally {
      setNoteBusy(false);
    }
  }

  return (
    <li className="ui-card student-section mp-review-card">
      <div className="mp-review-card__meta">
        <p className="ui-small student-muted ui-num">
          Q{it.itemIndex + 1} · Section {it.sectionIndex + 1} · {it.subject} · {it.title}
          {it.confidence ? ` · ${CONFIDENCE[it.confidence]}` : ''}
        </p>
        <div className="mp-review-card__badges">
          <span className="mp-review-badge ui-small" data-outcome={it.outcome}>
            {OUTCOME_LABEL[it.outcome]}
          </span>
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
      <p className="q2-stem">{it.stem}</p>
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
                    <strong>{isKey ? `Why ${letter(i)}.` : `Why not ${letter(i)}.`}</strong> {o.rationale}
                  </p>
                </section>
              ) : null}
            </div>
          );
        })}
      </div>
      <hr className="mp-review-card__rule" />
      <div className="mp-review-card__actions">
        <div className="mp-review-card__primary-actions">
          <button
            type="button"
            className="mp-save-btn"
            aria-pressed={isSaved}
            disabled={saveBusy}
            onClick={() => void handleToggleSave()}
          >
            <Bookmark size={16} strokeWidth={1.8} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
            <span>{isSaved ? 'Saved' : 'Save'}</span>
          </button>
          <button
            type="button"
            className="mp-note-btn"
            aria-expanded={isNoteOpen}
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
      {isNoteOpen ? (
        <QuestionNoteEditor
          note={noteText}
          busy={noteBusy}
          error={noteError}
          onSave={handleSaveNote}
          onClose={handleToggleNote}
        />
      ) : noteText ? (
        <QuestionNotePreview note={noteText} onEdit={handleToggleNote} />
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
  const act: MockReviewActions = actions ?? (preview ? previewActions : realActions);
  const {announcePolite} = useAnnouncer();
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [visibleLimit, setVisibleLimit] = useState(REVIEW_PAGE_SIZE);
  const hasInteractedRef = useRef(false);

  const counts = useMemo(() => {
    let wrong = 0;
    let skipped = 0;
    let marked = 0;
    let correct = 0;
    let sureMisses = 0;
    let slow = 0;
    let rushedWrong = 0;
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
      const pace = itemPace(it);
      if (pace === 'overtime') slow += 1;
      if (pace === 'rushed_wrong') rushedWrong += 1;
    }
    return {all: items.length, wrong, skipped, marked, correct, sureMisses, slow, rushedWrong};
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
      default:
        return items;
    }
  }, [filter, items]);

  const shown = useMemo(() => visible.slice(0, visibleLimit), [visible, visibleLimit]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    if (visible.length === 0) {
      announcePolite('No questions match this filter.');
    } else {
      announcePolite(`Showing ${visible.length} ${visible.length === 1 ? 'question' : 'questions'}.`);
    }
  }, [filter, visible.length, announcePolite]);

  const filters: ReadonlyArray<{id: ReviewFilter; label: string; count: number}> = [
    {id: 'all', label: 'All', count: counts.all},
    {id: 'wrong', label: 'Wrong', count: counts.wrong},
    {id: 'skipped', label: 'Skipped', count: counts.skipped},
    {id: 'marked', label: 'Marked', count: counts.marked},
    {id: 'correct', label: 'Correct', count: counts.correct},
    {id: 'slow', label: 'Slow', count: counts.slow},
    {id: 'rushed_wrong', label: 'Rushed wrong', count: counts.rushedWrong},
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

      {counts.sureMisses > 0 ? (
        <LinkButton href={`/practice?mock=${sessionId}`} size="lg" className="student-cta">
          Practise the Sure misses
        </LinkButton>
      ) : null}

      {visible.length === 0 ? (
        <section className="ui-card student-section">
          <p className="ui-small student-muted">No questions match this filter.</p>
        </section>
      ) : (
        <>
          <ol className="mp-review-list" aria-label="Mock review questions">
            {shown.map((it) => (
              <MockReviewCard key={it.itemIndex} item={it} actions={act} preview={preview} />
            ))}
          </ol>
          {visible.length > visibleLimit ? (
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
