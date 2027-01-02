'use client';

import {useEffect, useState} from 'react';
import {Button} from '../ui/Button';
import type {CardHistory} from '../../lib/traps';
import {
  describeSchedulingReason,
  formatAttemptMode,
  formatConfidenceLabel,
  formatHistoryDate,
  formatIntervalDays,
} from '../../lib/card-history.mjs';
import type {StudentActions} from './actions';

export function CardHistoryPanel({
  itemId,
  act,
}: {
  itemId: string;
  act: StudentActions;
}) {
  const [data, setData] = useState<CardHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    void act.cardHistoryAction(itemId).then((res) => {
      if (!alive) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.message);
        setData(null);
        return;
      }
      setData(res.data);
    });
    return () => {
      alive = false;
    };
  }, [act, attempt, itemId]);

  if (loading) {
    return (
      <section className="q2-more-sheet__panel q2-history" aria-label="Scheduling and history">
        <p className="ui-small student-muted">Loading scheduling history…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="q2-more-sheet__panel q2-history" aria-label="Scheduling and history">
        <p className="student-error" role="alert">
          {error}
        </p>
        <Button variant="secondary" size="md" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </Button>
      </section>
    );
  }

  const schedule = data?.schedule ?? null;
  const attempts = data?.attempts ?? [];

  if (!schedule && attempts.length === 0) {
    return (
      <section className="q2-more-sheet__panel q2-history" aria-label="Scheduling and history">
        <div className="q2-history__empty">
          <p className="q2-history__empty-title">First time seeing this card</p>
          <p className="q2-history__reason">
            {describeSchedulingReason(null, [])}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="q2-more-sheet__panel q2-history" aria-label="Scheduling and history">
      <dl className="q2-history__summary">
        <div className="q2-history__stat">
          <dt className="q2-history__label">Interval</dt>
          <dd className="q2-history__value ui-num">
            {schedule ? formatIntervalDays(schedule.intervalDays) : '—'}
          </dd>
        </div>
        <div className="q2-history__stat">
          <dt className="q2-history__label">Next due</dt>
          <dd className="q2-history__value ui-num">
            {schedule ? formatHistoryDate(schedule.dueOn) : '—'}
          </dd>
        </div>
        <div className="q2-history__stat">
          <dt className="q2-history__label">Reviews</dt>
          <dd className="q2-history__value ui-num">
            {schedule ? schedule.reps : 0}
          </dd>
        </div>
        <div className="q2-history__stat">
          <dt className="q2-history__label">Lapses</dt>
          <dd className="q2-history__value ui-num">
            {schedule ? schedule.lapses : 0}
          </dd>
        </div>
      </dl>

      <p className="q2-history__reason">
        {describeSchedulingReason(schedule, attempts)}
      </p>

      {attempts.length > 0 ? (
        <div className="q2-history__attempts">
          <h4 className="q2-more-sheet__heading">Recent attempts</h4>
          <ul className="q2-history__list">
            {attempts.map((row, idx) => (
              <li key={`${row.createdAt}-${idx}`} className="q2-history__row ui-num">
                <span className="q2-history__date">{formatHistoryDate(row.createdAt)}</span>
                <span className="q2-history__meta">{formatAttemptMode(row.mode)}</span>
                <span className="q2-history__meta">{formatConfidenceLabel(row.confidence)}</span>
                <span
                  className={
                    row.correct
                      ? 'q2-history__outcome q2-history__outcome--right'
                      : 'q2-history__outcome q2-history__outcome--wrong'
                  }
                >
                  {row.correct ? 'Correct' : 'Wrong'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
