'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  addDaysIso,
  buildCountdownPlan,
} from '../../lib/countdown-planner';
import type { RegisterRow } from '../../lib/traps';
import { TimelineBar } from '../svg/Charts';

const STORAGE_KEY = 'recall.planner.v1';
const DEFAULT_HORIZON_DAYS = 90;
const DEFAULT_DAILY_MINUTES = 60;
const MINUTE_OPTIONS: readonly number[] = [30, 45, 60, 90, 120];
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const MONTH_LABEL_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function parseValidIsoDate(value?: string | null): string | null {
  if (typeof value !== 'string') return null;
  return ISO_DATE_PATTERN.test(value) ? value : null;
}

function formatSittingMonth(iso: string): string {
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return MONTH_LABEL_FORMATTER.format(parsed);
}

function formatCountdownMeta(examDate: string, today: string, estimate: boolean): string {
  const days = Math.round(
    (Date.parse(`${examDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000
  );
  if (days < 0) return 'Date passed';
  if (days === 0) return estimate ? 'Exam day (est.)' : 'Exam day';
  const unit = days === 1 ? '1 day left' : `${days} days left`;
  return estimate ? `~${unit} (est.)` : unit;
}

interface StoredPlannerSettings {
  /** Left out until the learner picks a date: the planner never stores a date it made up. */
  examDate?: string;
  dailyMinutes: number;
}

export interface CountdownPlannerProps {
  today: string;
  register: RegisterRow[];
  /** Questions due for review today, from the server: the planner's review figure for today. */
  dueNow: number;
  /** Optional saved sitting month (YYYY-MM-DD) used as an estimate until an exact date is saved. */
  targetSitting?: string | null;
}

function readStoredSettings(): Partial<StoredPlannerSettings> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    const result: Partial<StoredPlannerSettings> = {};
    if (typeof record.examDate === 'string' && ISO_DATE_PATTERN.test(record.examDate)) {
      result.examDate = record.examDate;
    }
    if (
      typeof record.dailyMinutes === 'number' &&
      Number.isFinite(record.dailyMinutes) &&
      record.dailyMinutes > 0
    ) {
      result.dailyMinutes = Math.round(record.dailyMinutes);
    }
    return result;
  } catch {
    return null;
  }
}

function writeStoredSettings(settings: StoredPlannerSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors calmly.
  }
}

export function CountdownPlanner({ today, register, dueNow, targetSitting = null }: CountdownPlannerProps) {
  const defaultExamDate = useMemo(
    () => addDaysIso(today, DEFAULT_HORIZON_DAYS),
    [today]
  );

  const validSitting = parseValidIsoDate(targetSitting);
  const [exactExamDate, setExactExamDate] = useState<string | null>(null);
  const [dailyMinutes, setDailyMinutes] = useState<number>(DEFAULT_DAILY_MINUTES);

  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => {
      if (!alive) return;
      const saved = readStoredSettings();
      if (!saved) return;
      if (saved.examDate) {
        setExactExamDate(saved.examDate);
      }
      if (saved.dailyMinutes) {
        setDailyMinutes(saved.dailyMinutes);
      }
    });
    return () => { alive = false; };
  }, []);

  const activeExamDate = exactExamDate ?? validSitting;
  const dateSet = activeExamDate !== null;
  const isEstimate = exactExamDate === null && validSitting !== null;
  const examDate = activeExamDate ?? defaultExamDate;

  const plan = useMemo(() => {
    const baseInput = {
      examDate,
      today,
      dailyMinutes,
      register,
      dueNow,
    };
    return buildCountdownPlan(baseInput);
  }, [examDate, today, dailyMinutes, register, dueNow]);

  function handleExamDateChange(nextDate: string): void {
    if (!ISO_DATE_PATTERN.test(nextDate)) return;
    setExactExamDate(nextDate);
    writeStoredSettings({ examDate: nextDate, dailyMinutes });
  }

  function handleDailyMinutesChange(nextMinutes: number): void {
    setDailyMinutes(nextMinutes);
    writeStoredSettings(exactExamDate ? { examDate: exactExamDate, dailyMinutes: nextMinutes } : { dailyMinutes: nextMinutes });
  }

  const daysLabel =
    plan.daysLeft === 0
      ? 'Exam day'
      : plan.daysLeft === 1
        ? isEstimate ? '~1 day remaining' : '1 day remaining'
        : isEstimate ? `~${plan.daysLeft} days remaining` : `${plan.daysLeft} days remaining`;
  const sittingLabel = validSitting ? formatSittingMonth(validSitting) : null;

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
            {isEstimate && sittingLabel ? ` · estimated from ${sittingLabel}` : null}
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

      {isEstimate && sittingLabel ? (
        <p className="home-muted" style={{ margin: 0 }}>
          Estimated from your {sittingLabel} sitting. Enter an exact exam date anytime.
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
                  <Link href={`/bank/${encodeURIComponent(item.subject)}`}>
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
          Your register is clear. <Link href="/bank">Practise a subject</Link>
        </p>
      )}
      </> : null}
    </section>
  );
}

/** The Mark sheet's "Exam countdown" row: the saved date's days left, a sitting estimate, or a prompt to set one. */
export function CountdownLinkMeta({
  today,
  targetSitting = null,
}: {
  today: string;
  targetSitting?: string | null;
}) {
  const validSitting = parseValidIsoDate(targetSitting);
  const [label, setLabel] = useState(() =>
    validSitting ? formatCountdownMeta(validSitting, today, true) : 'Set a date'
  );
  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => {
      if (!alive) return;
      const saved = readStoredSettings();
      if (saved?.examDate) {
        setLabel(formatCountdownMeta(saved.examDate, today, false));
        return;
      }
      setLabel(validSitting ? formatCountdownMeta(validSitting, today, true) : 'Set a date');
    });
    return () => { alive = false; };
  }, [today, validSitting]);
  return <span className="ms2-meta">{label}</span>;
}
