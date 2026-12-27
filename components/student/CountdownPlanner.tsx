"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  WEEKDAY_LABELS,
  WEEKLY_PRESET_LIGHT_WEEKDAYS,
  addDaysIso,
  buildCountdownPlan,
  isoWeekdayIndex,
  normalizeWeeklySchedule,
  replanAfterMissedDays,
} from "../../lib/countdown-planner";
import {
  isValidSittingDate,
  SITTING_DATE_RANGE_ERROR,
  type ExamKey,
} from "../../lib/onboarding";
import type { RegisterRow } from "../../lib/traps";
import { TimelineBar } from "../svg/Charts";
import { Chip } from "../ui/Chip";
import { ExamDateField } from "./ExamDateField";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { useStudentActions } from "./actions-context";

const DEFAULT_HORIZON_DAYS = 90;
const DEFAULT_DAILY_MINUTES = 60;
const MINUTE_OPTIONS: readonly number[] = [30, 45, 60, 90, 120];
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isUniformSchedule(schedule: readonly number[]): boolean {
  if (schedule.length !== 7) return true;
  return schedule.every((m) => m === schedule[0] && m > 0);
}

function isLightWeekdaysPreset(schedule: readonly number[]): boolean {
  if (schedule.length !== 7) return false;
  return schedule.every((m, idx) => m === WEEKLY_PRESET_LIGHT_WEEKDAYS[idx]);
}

function representativeActiveMinutes(
  schedule: readonly number[],
  fallback: number,
): number {
  const active = schedule.filter((m) => m > 0);
  if (active.length === 0) return fallback;
  const avg = Math.round(active.reduce((sum, m) => sum + m, 0) / active.length);
  return Math.min(360, Math.max(15, avg));
}

export interface CountdownPlannerProps {
  today: string;
  register: RegisterRow[];
  /** Questions due for review today, from the server: the planner's review figure for today. */
  dueNow: number;
  /** Server-saved target exam track ('neetpg' | 'inicet'). */
  initialExam?: ExamKey;
  /** Server-saved target exam date (YYYY-MM-DD) or null when not yet picked. */
  initialExamDate?: string | null;
  /** Server-saved daily study minutes (defaults to 60). */
  initialDailyMinutes?: number;
  /** Optional server-saved Mon..Sun per-weekday study minutes (0 = rest day). */
  initialWeeklySchedule?: readonly number[] | null;
  /** Consecutive missed days computed on the server from recent activity. */
  missedDays?: number;
  /** Optional explicit daily new question cap from Settings. */
  dailyNewCap?: number | null;
  /** Optional explicit daily review cap from Settings. */
  dailyReviewCap?: number | null;
  /** Visual preview mode (uses local stand-in actions). */
  preview?: boolean;
}

export function CountdownPlanner({
  today,
  register,
  dueNow,
  initialExam = "neetpg",
  initialExamDate = null,
  initialDailyMinutes = DEFAULT_DAILY_MINUTES,
  initialWeeklySchedule = null,
  missedDays = 0,
  dailyNewCap = null,
  dailyReviewCap = null,
  preview = false,
}: CountdownPlannerProps) {
  const router = useRouter();
  const { actions: act } = useStudentActions();
  const defaultExamDate = useMemo(
    () => addDaysIso(today, DEFAULT_HORIZON_DAYS),
    [today],
  );

  const safeInitialMinutes =
    Number.isFinite(initialDailyMinutes) && initialDailyMinutes >= 15
      ? Math.round(initialDailyMinutes)
      : DEFAULT_DAILY_MINUTES;

  const hasInitialDate = Boolean(
    initialExamDate && ISO_DATE_PATTERN.test(initialExamDate),
  );
  const [exam, setExam] = useState<ExamKey>(
    initialExam === "inicet" ? "inicet" : "neetpg",
  );
  const [examDate, setExamDate] = useState<string>(
    hasInitialDate ? initialExamDate! : defaultExamDate,
  );
  const [inputDate, setInputDate] = useState<string>(
    hasInitialDate ? initialExamDate! : "",
  );
  const [dateError, setDateError] = useState<string | null>(null);
  // No invented exam date: until the learner sets one, the planner only asks for it.
  const [dateSet, setDateSet] = useState<boolean>(hasInitialDate);
  const [dailyMinutes, setDailyMinutes] = useState<number>(safeInitialMinutes);
  const [weeklySchedule, setWeeklySchedule] = useState<number[]>(() =>
    normalizeWeeklySchedule(initialWeeklySchedule, safeInitialMinutes),
  );
  const todayDow = useMemo(() => isoWeekdayIndex(today), [today]);
  // Null means editing all days uniformly; 0..6 means editing a specific Mon..Sun day.
  const [selectedDay, setSelectedDay] = useState<number | null>(() => {
    const initial = normalizeWeeklySchedule(
      initialWeeklySchedule,
      safeInitialMinutes,
    );
    return isUniformSchedule(initial) ? null : todayDow;
  });
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  const plan = useMemo(() => {
    const baseInput = {
      examDate,
      today,
      dailyMinutes,
      weeklySchedule,
      register,
      dueNow,
      dailyNewCap,
      dailyReviewCap,
    };
    if (missedDays > 0) {
      return replanAfterMissedDays(baseInput, missedDays);
    }
    return buildCountdownPlan(baseInput);
  }, [
    examDate,
    today,
    dailyMinutes,
    weeklySchedule,
    register,
    dueNow,
    missedDays,
    dailyNewCap,
    dailyReviewCap,
  ]);

  const activeDaysCount = weeklySchedule.filter((m) => m > 0).length;
  const restDaysCount = 7 - activeDaysCount;
  const uniformActive = isUniformSchedule(weeklySchedule);
  const lightWeekdaysActive = isLightWeekdaysPreset(weeklySchedule);
  const editingDayMinutes =
    selectedDay === null ? dailyMinutes : weeklySchedule[selectedDay];
  const cannotMarkSelectedAsRest =
    selectedDay !== null &&
    activeDaysCount <= 1 &&
    weeklySchedule[selectedDay] > 0;

  async function persist(
    nextDate: string | null,
    nextMinutes: number,
    nextSchedule: number[],
  ): Promise<void> {
    setSaving(true);
    setSaveStatus(null);
    const result = await act.savePlannerAction({
      examDate: nextDate,
      dailyMinutes: nextMinutes,
      weeklySchedule: nextSchedule,
    });
    setSaving(false);
    setSaveStatus(
      result.ok
        ? { tone: "ok", text: "Plan saved across devices." }
        : { tone: "error", text: result.message },
    );
  }

  function handleExamDateChange(nextDate: string): void {
    setInputDate(nextDate);
    if (nextDate === "") {
      setDateError(null);
      setDateSet(false);
      void persist(null, dailyMinutes, weeklySchedule);
      return;
    }
    if (!isValidSittingDate(nextDate, today)) {
      setDateError(SITTING_DATE_RANGE_ERROR);
      return;
    }
    setDateError(null);
    setExamDate(nextDate);
    setDateSet(true);
    void persist(nextDate, dailyMinutes, weeklySchedule);
  }

  function applySchedule(
    nextSchedule: number[],
    nextBaseMinutes?: number,
  ): void {
    const repMinutes =
      nextBaseMinutes ??
      representativeActiveMinutes(nextSchedule, dailyMinutes);
    setWeeklySchedule(nextSchedule);
    setDailyMinutes(repMinutes);
    void persist(dateSet ? examDate : null, repMinutes, nextSchedule);
  }

  function handlePresetUniform(): void {
    const targetMin = dailyMinutes >= 15 ? dailyMinutes : DEFAULT_DAILY_MINUTES;
    setSelectedDay(null);
    applySchedule(
      [
        targetMin,
        targetMin,
        targetMin,
        targetMin,
        targetMin,
        targetMin,
        targetMin,
      ],
      targetMin,
    );
  }

  function handlePresetLightWeekdays(): void {
    const next = [...WEEKLY_PRESET_LIGHT_WEEKDAYS];
    setSelectedDay(todayDow);
    applySchedule(next);
  }

  function handleClearRestDays(): void {
    if (restDaysCount === 0) return;
    const fill = dailyMinutes >= 15 ? dailyMinutes : DEFAULT_DAILY_MINUTES;
    const next = weeklySchedule.map((m) => (m === 0 ? fill : m));
    applySchedule(next);
  }

  function handleSelectDay(dayIdx: number): void {
    setSelectedDay(dayIdx);
  }

  function handleBudgetChipClick(minutes: number): void {
    if (selectedDay === null) {
      if (minutes <= 0) return;
      applySchedule(
        [minutes, minutes, minutes, minutes, minutes, minutes, minutes],
        minutes,
      );
      return;
    }
    if (minutes === 0 && cannotMarkSelectedAsRest) {
      return;
    }
    const next = weeklySchedule.map((val, idx) =>
      idx === selectedDay ? minutes : val,
    );
    applySchedule(next);
  }

  async function handleExamChange(nextExam: ExamKey): Promise<void> {
    if (nextExam === exam) return;
    const prevExam = exam;
    setExam(nextExam);
    setSaving(true);
    setSaveStatus(null);
    const result = await act.setExamTrackAction(nextExam);
    setSaving(false);
    if (!result.ok) {
      setExam(prevExam);
      setSaveStatus({ tone: "error", text: result.message });
      return;
    }
    setSaveStatus({ tone: "ok", text: "Exam track saved." });
    if (!preview) {
      router.refresh();
    }
  }

  const bufferDisplay = Math.min(plan.daysLeft, plan.bufferDays);
  const todayLabel = WEEKDAY_LABELS[plan.todayWeekdayIndex] ?? "Today";
  const runwaySegments = [
    { frac: Math.max(0, plan.effectiveStudyDays), tone: "blue" as const },
    ...(plan.restDaysRemaining > 0
      ? [{ frac: plan.restDaysRemaining, tone: "line" as const }]
      : []),
    { frac: bufferDisplay, tone: "ink-hatch" as const },
  ];

  return (
    <section
      className="ms2-card ms2-planner"
      aria-labelledby="countdown-planner-heading"
    >
      <div className="ms2-planner__head">
        <div className="ms2-planner__title-group">
          <h2 id="countdown-planner-heading" className="ms2-h2">
            Countdown planner
          </h2>
          <p className="ms2-meta ms2-planner__sub">
            {!dateSet ? (
              "Set your exam date to see a daily split."
            ) : (
              <>
                {plan.daysLeft === 0 ? (
                  "Exam day"
                ) : plan.daysLeft === 1 ? (
                  <>
                    <span className="ui-num">1</span> day remaining
                  </>
                ) : (
                  <>
                    <span className="ui-num">{plan.daysLeft}</span> days
                    remaining
                  </>
                )}
                {plan.daysLeft > plan.bufferDays ? (
                  <>
                    {" "}
                    · <span className="ui-num">
                      {plan.effectiveStudyDays}
                    </span>{" "}
                    study days (
                    {plan.restDaysRemaining > 0 ? (
                      <>
                        <span className="ui-num">{plan.restDaysRemaining}</span>{" "}
                        rest days,{" "}
                      </>
                    ) : null}
                    <span className="ui-num">{plan.bufferDays}</span>-day review
                    buffer)
                  </>
                ) : plan.daysLeft > 0 ? (
                  " · Final review window"
                ) : (
                  " · Focus on calm recall"
                )}
              </>
            )}
          </p>
        </div>
        {dateSet ? (
          <div className="ms2-planner__readout">
            <strong className="ms2-planner__target ui-num">
              {plan.dailyTotalTarget} q/day
            </strong>
            <span className="ms2-meta ms2-planner__budget ui-num">
              {plan.isRestDay ? (
                `Today (${todayLabel}) · Rest day`
              ) : (
                <>
                  Today ({todayLabel}) · {plan.todayMinutes} min · of{" "}
                  {plan.dailyQuestionBudget}/day budget
                </>
              )}
            </span>
          </div>
        ) : null}
      </div>

      {dateSet && plan.daysLeft > 0 ? (
        <div className="ms2-planner__charts">
          <div className="ms2-planner__chart">
            <div className="ms2-planner__chart-head">
              <span className="ms2-planner__chart-title">Exam runway</span>
              <div className="ms2-planner__legend">
                <span className="ms2-planner__legend-item">
                  <svg
                    className="ms2-planner__swatch"
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    aria-hidden="true"
                  >
                    <rect
                      x="0"
                      y="0"
                      width="10"
                      height="10"
                      rx="2"
                      fill="var(--ink-blue)"
                    />
                  </svg>
                  <span className="ui-num">
                    {plan.effectiveStudyDays} study days
                  </span>
                </span>
                {plan.restDaysRemaining > 0 ? (
                  <span className="ms2-planner__legend-item">
                    <svg
                      className="ms2-planner__swatch"
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                      aria-hidden="true"
                    >
                      <rect
                        x="0.5"
                        y="0.5"
                        width="9"
                        height="9"
                        rx="1.5"
                        fill="var(--line)"
                        stroke="var(--control-border)"
                        strokeWidth="1"
                      />
                    </svg>
                    <span className="ui-num">
                      {plan.restDaysRemaining} rest
                    </span>
                  </span>
                ) : null}
                <span className="ms2-planner__legend-item">
                  <svg
                    className="ms2-planner__swatch"
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    aria-hidden="true"
                  >
                    <rect
                      x="0.5"
                      y="0.5"
                      width="9"
                      height="9"
                      rx="1.5"
                      fill="var(--surface-2)"
                    />
                    <rect
                      x="0.5"
                      y="0.5"
                      width="9"
                      height="9"
                      rx="1.5"
                      fill="url(#recall-hatch-ink)"
                      stroke="var(--ink-2)"
                      strokeWidth="1"
                    />
                  </svg>
                  <span className="ui-num">{bufferDisplay}-day buffer</span>
                </span>
                <span className="ms2-planner__legend-item">
                  <svg
                    className="ms2-planner__swatch"
                    width="4"
                    height="12"
                    viewBox="0 0 4 12"
                    aria-hidden="true"
                  >
                    <line
                      x1="2"
                      y1="0"
                      x2="2"
                      y2="12"
                      stroke="var(--ink)"
                      strokeWidth="2"
                      strokeDasharray={!plan.onTrack ? "3 2" : undefined}
                    />
                  </svg>
                  <span>Today</span>
                </span>
              </div>
            </div>
            <TimelineBar
              segments={runwaySegments}
              markerFrac={
                plan.daysLeft > 0
                  ? Math.min(0.95, 1 / Math.max(1, plan.daysLeft))
                  : 0
              }
              markerDanger={!plan.onTrack}
              height={18}
              label={`Exam runway: ${plan.effectiveStudyDays} active study days${plan.restDaysRemaining > 0 ? `, ${plan.restDaysRemaining} rest days` : ""}, and ${plan.bufferDays}-day review buffer`}
            />
          </div>

          <div className="ms2-planner__chart">
            <div className="ms2-planner__chart-head">
              <span className="ms2-planner__chart-title">
                Today&apos;s split
              </span>
              <div className="ms2-planner__legend">
                <span className="ms2-planner__legend-item">
                  <svg
                    className="ms2-planner__swatch"
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    aria-hidden="true"
                  >
                    <rect
                      x="0"
                      y="0"
                      width="10"
                      height="10"
                      rx="2"
                      fill="var(--ink-blue)"
                    />
                  </svg>
                  <span className="ui-num">
                    {plan.dailyReviewTarget} review
                  </span>
                </span>
                <span className="ms2-planner__legend-item">
                  <svg
                    className="ms2-planner__swatch"
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    aria-hidden="true"
                  >
                    <rect
                      x="0.5"
                      y="0.5"
                      width="9"
                      height="9"
                      rx="1.5"
                      fill="var(--ink-blue-soft)"
                      stroke="var(--ink-blue)"
                      strokeWidth="1"
                    />
                  </svg>
                  <span className="ui-num">{plan.dailyNewTarget} new</span>
                </span>
              </div>
            </div>
            {plan.isRestDay ? (
              <div className="ms2-planner__rest-banner" role="status">
                <p className="ms2-planner__rest-title">
                  Scheduled rest day — zero questions required today.
                </p>
                <p className="ms2-meta ms2-planner__rest-meta ui-num">
                  {plan.nextStudyDay ? (
                    <>
                      Next scheduled session: {plan.nextStudyDay.label} (
                      {plan.nextStudyDay.questionBudget} q ·{" "}
                      {plan.nextStudyDay.minutes} min).{" "}
                    </>
                  ) : null}
                  <Link
                    href="/practice?extra=1"
                    className="ms2-planner__subject-link"
                  >
                    Practise freely anyway
                  </Link>
                </p>
              </div>
            ) : (
              <TimelineBar
                segments={[
                  { frac: Math.max(0, plan.dailyReviewTarget), tone: "blue" },
                  { frac: Math.max(0, plan.dailyNewTarget), tone: "blue-soft" },
                ]}
                height={12}
                label={`Daily split: ${plan.dailyReviewTarget} review and ${plan.dailyNewTarget} new questions`}
              />
            )}
          </div>
        </div>
      ) : null}

      <div className="ms2-planner__controls">
        <div className="ms2-planner__controls-left">
          <div className="planner-exam-field">
            <span id="countdown-exam-label" className="ms2-meta">
              Exam
            </span>
            <SegmentedTabs
              mode="radiogroup"
              aria-labelledby="countdown-exam-label"
              value={exam}
              onChange={(nextExam) => void handleExamChange(nextExam)}
              items={[
                { id: "neetpg", label: "NEET-PG", disabled: saving },
                { id: "inicet", label: "INI-CET", disabled: saving },
              ]}
            />
          </div>

          <ExamDateField
            id="countdown-exam-date"
            label="Exam date"
            value={inputDate}
            today={today}
            onChange={handleExamDateChange}
            error={dateError}
            className="ms2-planner__date"
          />
        </div>

        <div
          className="ms2-planner__presets"
          role="group"
          aria-label="Weekly schedule presets"
        >
          <button
            type="button"
            className="ms2-planner__preset-btn"
            aria-pressed={uniformActive}
            data-selected={uniformActive ? "true" : "false"}
            onClick={handlePresetUniform}
            disabled={saving}
          >
            Same every day
          </button>
          <button
            type="button"
            className="ms2-planner__preset-btn"
            aria-pressed={lightWeekdaysActive}
            data-selected={lightWeekdaysActive ? "true" : "false"}
            onClick={handlePresetLightWeekdays}
            disabled={saving}
          >
            Light weekdays
          </button>
          <button
            type="button"
            className="ms2-planner__preset-btn"
            onClick={handleClearRestDays}
            disabled={saving || restDaysCount === 0}
          >
            Clear rest days
          </button>
        </div>
      </div>

      <div className="ms2-planner__week-block">
        <div
          className="ms2-planner__week-grid"
          role="group"
          aria-label="Weekly study schedule"
        >
          {plan.weekSummary.map((day) => {
            const isSelected = selectedDay === day.weekdayIndex;
            const isHeavy = !day.isRest && day.minutes >= 90;
            return (
              <button
                key={day.label}
                type="button"
                className="ms2-planner__day-cell"
                aria-pressed={isSelected}
                data-selected={isSelected ? "true" : "false"}
                data-rest={day.isRest ? "true" : "false"}
                data-heavy={isHeavy ? "true" : "false"}
                data-today={day.isToday ? "true" : "false"}
                onClick={() => handleSelectDay(day.weekdayIndex)}
              >
                <span className="ms2-planner__day-top">
                  <span className="ms2-planner__day-name">{day.label}</span>
                  {day.isRest ? (
                    <span className="ms2-planner__quiet-badge">Quiet</span>
                  ) : null}
                </span>
                <span className="ms2-planner__day-min ui-num">
                  {day.isRest ? "Rest" : `${day.minutes} min`}
                </span>
                <span className="ms2-planner__day-q ui-num">
                  {day.questionBudget} q
                </span>
              </button>
            );
          })}
        </div>

        <div className="ms2-planner__day-editor">
          <span className="ms2-meta ms2-planner__editor-label">
            {selectedDay === null
              ? "All days budget"
              : `${WEEKDAY_LABELS[selectedDay]} budget`}
          </span>
          <div
            className="student-chips"
            role="group"
            aria-label={
              selectedDay === null
                ? "Daily study minutes"
                : `${WEEKDAY_LABELS[selectedDay]} study minutes`
            }
          >
            {selectedDay !== null ? (
              <Chip
                selected={editingDayMinutes === 0}
                showCheck={false}
                data-selected={editingDayMinutes === 0 ? "true" : "false"}
                disabled={cannotMarkSelectedAsRest}
                onClick={() => handleBudgetChipClick(0)}
              >
                Rest
              </Chip>
            ) : null}
            {MINUTE_OPTIONS.map((minutes) => {
              const isSelected = editingDayMinutes === minutes;
              return (
                <Chip
                  key={minutes}
                  selected={isSelected}
                  showCheck={false}
                  className="ui-num"
                  data-selected={isSelected ? "true" : "false"}
                  onClick={() => handleBudgetChipClick(minutes)}
                >
                  {minutes} min
                </Chip>
              );
            })}
          </div>
          {cannotMarkSelectedAsRest ? (
            <p className="ms2-meta ms2-planner__note">
              Keep at least one active study day each week.
            </p>
          ) : null}
        </div>

        <p className="ms2-meta ms2-planner__note">
          Planned rest days skip reminders and never trigger missed-day
          replanning.
        </p>
      </div>

      {saving || saveStatus ? (
        <p
          role="status"
          className={`${saveStatus?.tone === "error" ? "student-error" : "ms2-meta"} ms2-planner__status`}
        >
          {saving ? "Saving plan…" : saveStatus?.text}
        </p>
      ) : null}

      {dateSet ? (
        <>
          {plan.replanNote ? (
            <p role="status" className="ms2-meta ms2-planner__note ui-num">
              {plan.replanNote}
            </p>
          ) : null}

          {!plan.onTrack && plan.neededMinutesPerDay !== null ? (
            <p role="status" className="ms2-meta ms2-planner__note">
              At your current weekly pace you&apos;ll keep steady momentum; to
              cover all <span className="ui-num">{plan.totalUnseen}</span>{" "}
              unseen questions before the buffer, aim for{" "}
              <strong className="ui-num">
                {plan.neededMinutesPerDay} min/day
              </strong>{" "}
              on study days.
            </p>
          ) : plan.isMaintenanceMode ? (
            <p className="ms2-meta ms2-planner__note">
              All <span className="ui-num">{plan.totalBank}</span> bank
              questions have been seen — you&apos;re in steady maintenance mode.
            </p>
          ) : null}

          {plan.prioritySubjects.length > 0 ? (
            <div className="ms2-planner__priority">
              <h3 className="ms2-planner__priority-h">Priority subjects</h3>
              <ul className="ms2-planner__priority-list">
                {plan.prioritySubjects.map((item) => (
                  <li key={item.subject} className="ms2-planner__priority-row">
                    <div className="ms2-planner__priority-main">
                      <Link
                        href={`/bank/${encodeURIComponent(item.subject)}`}
                        className="ms2-planner__subject-link"
                      >
                        {item.subject}
                      </Link>
                      <span className="ms2-meta ui-num"> · {item.reason}</span>
                    </div>
                    <span className="ms2-planner__share ui-num">
                      {item.dailyShare} q/day
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="ms2-meta ms2-planner__note">
              Your register is clear.{" "}
              <Link href="/bank">Practise a subject</Link>
            </p>
          )}
        </>
      ) : null}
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
  let label = "Set a date";
  if (examDate && ISO_DATE_PATTERN.test(examDate)) {
    const days = Math.round(
      (Date.parse(`${examDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
        86_400_000,
    );
    label =
      days > 1
        ? `${days} days left`
        : days === 1
          ? "1 day left"
          : days === 0
            ? "Exam day"
            : "Date passed";
  }
  return <span className="ms2-meta ui-num">{label}</span>;
}
