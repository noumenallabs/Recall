'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  addDaysIso,
  buildCountdownPlan,
  replanAfterMissedDays,
} from '../../lib/countdown-planner';
import type { RegisterRow } from '../../lib/traps';
import { TimelineBar } from '../svg/Charts';
import { previewActions, realActions } from './actions';

const DEFAULT_HORIZON_DAYS = 90;
const DEFAULT_DAILY_MINUTES = 60;
const MINUTE_OPTIONS: readonly number[] = [30, 45, 60, 90, 120];
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface CountdownPlannerProps {
  today: string;
  register: RegisterRow[];
  /** Questions due for review today, from the server: the planner's review figure for today. */
  dueNow: number;
  /** Server-saved target exam date (YYYY-MM-DD) or null when not yet picked. */
  initialExamDate?: string | null;
  /** Server-saved daily study minutes (defaults to 60). */
  initialDailyMinutes?: number;
  /** Consecutive missed days computed on the server from recent activity. */
  missedDays?: number;
  /** Visual preview mode (uses local stand-in actions). */
  preview?: boolean;
}

export function CountdownPlanner({
  today,
  register,
  dueNow,
  initialExamDate = null,
  initialDailyMinutes = DEFAULT_DAILY_MINUTES,
  missedDays = 0,
  preview = false,
}: CountdownPlannerProps) {
  const act = preview ? previewActions : realActions;
  const defaultExamDate = useMemo(
    () => addDaysIso(today, DEFAULT_HORIZON_DAYS),
    [today]
  );

  const hasInitialDate = Boolean(initialExamDate && ISO_DATE_PATTERN.test(initialExamDate));
  const [examDate, setExamDate] = useState<string>(
    hasInitialDate ? initialExamDate! : defaultExamDate
  );
  // No invented exam date: until the learner sets one, the planner only asks for it.
  const [dateSet, setDateSet] = useState<boolean>(hasInitialDate);
  const [dailyMinutes, setDailyMinutes] = useState<number>(
    Number.isFinite(initialDailyMinutes) && initialDailyMinutes >= 15
      ? Math.round(initialDailyMinutes)
      : DEFAULT_DAILY_MINUTES
  );
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const plan = useMemo(() => {
    const baseInput = {
      examDate,
      today,
      dailyMinutes,
      register,
      dueNow,
    };
    if (missedDays > 0) {
      return replanAfterMissedDays(baseInput, missedDays);
    }
    return buildCountdownPlan(baseInput);
  }, [examDate, today, dailyMinutes, register, dueNow, missedDays]);

  async function persist(nextDate: string | null, nextMinutes: number): Promise<void> {
    setSaving(true);
    setSaveStatus(null);
    const result = await act.savePlannerAction({
      examDate: nextDate,
      dailyMinutes: nextMinutes,
    });
    setSaving(false);
    setSaveStatus(
      result.ok
        ? { tone: 'ok', text: 'Plan saved across devices.' }
        : { tone: 'error', text: result.message }
    );
  }

  function handleExamDateChange(nextDate: string): void {
    if (nextDate === '') {
      setDateSet(false);
      void persist(null, dailyMinutes);
      return;
    }
    if (!ISO_DATE_PATTERN.test(nextDate)) return;
    setExamDate(nextDate);
    setDateSet(true);
    void persist(nextDate, dailyMinutes);
  }

  function handleDailyMinutesChange(nextMinutes: number): void {
    setDailyMinutes(nextMinutes);
    void persist(dateSet ? examDate : null, nextMinutes);
  }

  const daysLabel =
    plan.daysLeft === 0
      ? 'Exam day'
      : plan.daysLeft === 1
        ? '1 day remaining'
        : `${plan.daysLeft} days remaining`;

  return (
    <section
      className="home-paper student-stack"
      aria-labelledby="countdown-planner-heading"
    >
      <div className="home-row" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 id="countdown-planner-heading" className="home-h2">
            Countdown planner
          </h2>
          <p className="home-muted" style={{ marginTop: 4 }}>
            {!dateSet ? 'Set your exam date to see a daily split.' : daysLabel}
            {!dateSet ? null : plan.daysLeft > plan.bufferDays
              ? ` · ${plan.effectiveStudyDays} study days (${plan.bufferDays}-day review buffer)`
              : plan.daysLeft > 0
                ? ' · Final review window'
                : ' · Focus on calm recall'}
          </p>
        </div>
        {dateSet ? <div className="goal-ring-row">
          <span className="goal-ring-row__pill">
            <strong>{plan.dailyTotalTarget} q/day</strong> ({plan.dailyReviewTarget} review / {plan.dailyNewTarget} new)
          </span>
        </div> : null}
      </div>

      {dateSet && plan.daysLeft > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <TimelineBar
            segments={[
              { frac: Math.max(0, plan.effectiveStudyDays), tone: 'blue' },
              { frac: Math.min(plan.daysLeft, plan.bufferDays), tone: 'ink-hatch' },
            ]}
            markerFrac={plan.daysLeft > 0 ? Math.min(0.95, 1 / Math.max(1, plan.daysLeft)) : 0}
            markerDanger={!plan.onTrack}
            height={18}
            label={`Exam runway: ${plan.effectiveStudyDays} active study days and ${plan.bufferDays}-day review buffer`}
          />
          <TimelineBar
            segments={[
              { frac: Math.max(0, plan.dailyReviewTarget), tone: 'blue' },
              { frac: Math.max(0, plan.dailyNewTarget), tone: 'blue-soft' },
            ]}
            height={12}
            label={`Daily split: ${plan.dailyReviewTarget} review and ${plan.dailyNewTarget} new questions`}
          />
        </div>
      ) : null}

      <div className="home-row" style={{ flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <label htmlFor="countdown-exam-date" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span className="home-muted">Exam date</span>
          <input
            id="countdown-exam-date"
            type="date"
            value={dateSet ? examDate : ''}
            min={today}
            onChange={(event) => handleExamDateChange(event.target.value)}
            style={{
              padding: '6px 10px',
              borderRadius: 'var(--radius-sm, 6px)',
              border: '1px solid var(--line)',
              background: 'var(--surface)',
              color: 'var(--ink)',
              fontSize: '0.9rem',
            }}
          />
        </label>

        <div className="platform-chips" role="group" aria-label="Daily study minutes">
          {MINUTE_OPTIONS.map((minutes) => {
            const isSelected = dailyMinutes === minutes;
            return (
              <button
                key={minutes}
                type="button"
                className="platform-chip"
                aria-pressed={isSelected}
                data-selected={isSelected ? 'true' : 'false'}
                onClick={() => handleDailyMinutesChange(minutes)}
              >
                {minutes} min
              </button>
            );
          })}
        </div>
      </div>

      {saving || saveStatus ? (
        <p
          role="status"
          className={saveStatus?.tone === 'error' ? 'student-error' : 'home-muted'}
          style={{ margin: 0 }}
        >
          {saving ? 'Saving plan…' : saveStatus?.text}
        </p>
      ) : null}

      {dateSet ? <>
      <div className="home-row" style={{ flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <p className="home-muted" style={{ margin: 0 }}>
          Today&apos;s split: <strong>{plan.dailyReviewTarget} Review</strong> ·{' '}
          <strong>{plan.dailyNewTarget} New</strong> (budget {plan.dailyQuestionBudget}/day)
        </p>
      </div>

      {plan.replanNote ? (
        <p role="status" className="home-muted" style={{ margin: 0 }}>
          {plan.replanNote}
        </p>
      ) : null}

      {!plan.onTrack && plan.neededMinutesPerDay !== null ? (
        <p role="status" className="home-muted" style={{ margin: 0 }}>
          At {plan.dailyMinutes} min/day you&apos;ll keep steady momentum; to cover
          all {plan.totalUnseen} unseen questions before the buffer, aim for{' '}
          <strong>{plan.neededMinutesPerDay} min/day</strong>.
        </p>
      ) : plan.isMaintenanceMode ? (
        <p className="home-muted" style={{ margin: 0 }}>
          All {plan.totalBank} bank questions have been seen — you&apos;re in steady
          maintenance mode.
        </p>
      ) : null}

      {plan.prioritySubjects.length > 0 ? (
        <div className="student-stack" style={{ gap: 8 }}>
          <h3 className="home-h3">Priority subjects</h3>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {plan.prioritySubjects.map((item) => (
              <li
                key={item.subject}
                className="home-row"
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm, 6px)',
                  border: '1px solid var(--line)',
                }}
              >
                <div>
                  <Link href={`/hunt?subject=${encodeURIComponent(item.subject)}`}>
                    <strong>{item.subject}</strong>
                  </Link>
                  <span className="home-muted"> · {item.reason}</span>
                </div>
                <span className="ui-num home-muted">{item.dailyShare} q/day</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="home-muted" style={{ margin: 0 }}>
          Your register is clear. <Link href="/hunt">Practise a subject</Link>
        </p>
      )}
      </> : null}
    </section>
  );
}

/** The Mark sheet's "Exam countdown" row: the server-saved date's days left, or a prompt to set one. */
export function CountdownLinkMeta({
  today,
  examDate = null,
}: {
  today: string;
  examDate?: string | null;
}) {
  let label = 'Set a date';
  if (examDate && ISO_DATE_PATTERN.test(examDate)) {
    const days = Math.round(
      (Date.parse(`${examDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000
    );
    label =
      days > 1
        ? `${days} days left`
        : days === 1
          ? '1 day left'
          : days === 0
            ? 'Exam day'
            : 'Date passed';
  }
  return <span className="ms2-meta">{label}</span>;
}

export default CountdownPlanner;
