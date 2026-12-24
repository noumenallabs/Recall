'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {Chip} from '../ui/Chip';
import {LinkButton} from '../ui/Button';
import {OptionButton} from '../ui/OptionButton';
import {useAnnouncer} from '../ui/LiveRegion';
import {QuestionIssueForm} from './QuestionIssueForm';
import type {MockReviewItem} from '../../lib/traps';
import {NEET_PG_TARGET_SEC, classifyPace, formatQuestionDuration} from '../../lib/pacing';

type ReviewFilter = 'all' | 'wrong' | 'skipped' | 'marked' | 'correct' | 'slow' | 'rushed_wrong';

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

export function MockReviewClient({
  sessionId,
  items,
}: {
  sessionId: string;
  items: ReadonlyArray<MockReviewItem>;
}) {
  const {announcePolite} = useAnnouncer();
  const [filter, setFilter] = useState<ReviewFilter>('all');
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
        <ol className="mp-review-list" aria-label="Mock review questions">
          {visible.map((it) => {
            const pace = itemPace(it);
            const hasTime = typeof it.elapsedMs === 'number' && Number.isFinite(it.elapsedMs);
            const durationText = hasTime ? formatQuestionDuration(it.elapsedMs) : null;
            const paceSuffix =
              pace === 'overtime' ? ' · Slow' : pace === 'rushed_wrong' ? ' · Rushed' : '';
            return (
              <li key={it.itemIndex} className="ui-card student-section mp-review-card">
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
              {it.versionId ? (
                <QuestionIssueForm itemId={it.itemId} versionId={it.versionId} />
              ) : null}
            </li>
            );
          })}
        </ol>
      )}

      <LinkButton href="/mock" variant="secondary">Back to Timed mock</LinkButton>
    </>
  );
}
