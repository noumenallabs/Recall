"use client";

import { useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  dailyQuestionBudget,
  sittingMonthOptions,
  type ExamKey,
} from "../../lib/onboarding";
import { previewActions, realActions } from "./actions";

const MINUTE_OPTIONS: readonly number[] = [30, 45, 60, 90, 120];
const DEFAULT_DAILY_MINUTES = 60;

export interface HomeExamSetupProps {
  today: string;
  initialExam?: ExamKey;
  initialTargetSitting?: string | null;
  initialDailyMinutes?: number;
  preview?: boolean;
}

export function HomeExamSetup({
  today,
  initialExam = "neetpg",
  initialTargetSitting = null,
  initialDailyMinutes = DEFAULT_DAILY_MINUTES,
  preview = false,
}: HomeExamSetupProps) {
  const router = useRouter();
  const act = preview ? previewActions : realActions;

  const headingId = useId();
  const examGroupLabelId = useId();
  const sittingSelectId = useId();
  const formId = useId();

  const sittingOptions = useMemo(() => {
    const anchor = /^\d{4}-\d{2}-\d{2}$/.test(today)
      ? new Date(`${today}T00:00:00Z`)
      : new Date();
    return sittingMonthOptions(anchor);
  }, [today]);

  const defaultSitting =
    initialTargetSitting ??
    sittingOptions[6]?.value ??
    sittingOptions[0]?.value ??
    "";

  const [exam, setExam] = useState<ExamKey>(
    initialExam === "inicet" ? "inicet" : "neetpg",
  );
  const [targetSitting, setTargetSitting] = useState<string>(defaultSitting);
  const [dailyMinutes, setDailyMinutes] = useState<number>(
    Number.isFinite(initialDailyMinutes) && initialDailyMinutes >= 15
      ? Math.round(initialDailyMinutes)
      : DEFAULT_DAILY_MINUTES,
  );
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hidden) return null;

  async function handleSave(): Promise<void> {
    setSaving(true);
    setError(null);
    const result = await act.saveExamSetupAction({
      exam,
      targetSitting: targetSitting || null,
      dailyMinutes,
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setHidden(true);
    if (!preview) {
      router.refresh();
    }
  }

  async function handleDismiss(): Promise<void> {
    setHidden(true);
    setError(null);
    const result = await act.dismissExamSetupAction();
    if (!result.ok) {
      setHidden(false);
      setError(result.message);
      return;
    }
    if (!preview) {
      router.refresh();
    }
  }

  return (
    <section
      className="h2-card h2-exam-setup"
      aria-labelledby={headingId}
      data-testid="home-exam-setup"
    >
      <div className="h2-exam-setup__head">
        <div>
          <h2 id={headingId} className="h2-section-title">
            Set your exam &amp; target date
          </h2>
          <p className="h2-meta h2-exam-setup__sub">
            Sets negative marking and scales your daily paper to your exam date.
          </p>
        </div>
        <div className="h2-exam-setup__head-actions">
          <button
            type="button"
            className="ui-btn ui-btn--secondary"
            aria-expanded={open}
            aria-controls={formId}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Close" : "Set up"}
          </button>
          <button
            type="button"
            className="h2-exam-setup__dismiss"
            onClick={() => void handleDismiss()}
            disabled={saving}
          >
            Dismiss
          </button>
        </div>
      </div>

      <div id={formId} className="h2-exam-setup__form" hidden={!open}>
        <div className="h2-exam-setup__row">
          <div className="h2-exam-setup__field">
            <span id={examGroupLabelId} className="h2-exam-setup__label">
              Exam
            </span>
            <div
              className="h2-exam-setup__segmented"
              role="group"
              aria-labelledby={examGroupLabelId}
            >
              <button
                type="button"
                className="h2-exam-setup__seg-btn"
                aria-pressed={exam === "neetpg"}
                data-selected={exam === "neetpg" ? "true" : "false"}
                onClick={() => setExam("neetpg")}
                disabled={saving}
              >
                NEET-PG (+4 / −1)
              </button>
              <button
                type="button"
                className="h2-exam-setup__seg-btn"
                aria-pressed={exam === "inicet"}
                data-selected={exam === "inicet" ? "true" : "false"}
                onClick={() => setExam("inicet")}
                disabled={saving}
              >
                INI-CET (+1 / −⅓)
              </button>
            </div>
          </div>

          <div className="h2-exam-setup__field">
            <label htmlFor={sittingSelectId} className="h2-exam-setup__label">
              Sitting month
            </label>
            <select
              id={sittingSelectId}
              className="h2-exam-setup__select"
              value={targetSitting}
              onChange={(event) => setTargetSitting(event.target.value)}
              disabled={saving}
            >
              {sittingOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              <option value="">Not decided yet</option>
            </select>
          </div>
        </div>

        <div className="h2-exam-setup__footer">
          <div
            className="h2-exam-setup__chips"
            role="group"
            aria-label="Daily study time"
          >
            {MINUTE_OPTIONS.map((minutes) => {
              const isSelected = dailyMinutes === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  className="h2-exam-setup__chip"
                  aria-pressed={isSelected}
                  data-selected={isSelected ? "true" : "false"}
                  onClick={() => setDailyMinutes(minutes)}
                  disabled={saving}
                >
                  {minutes} min
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="ui-btn ui-btn--primary h2-exam-setup__save"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save plan"}
          </button>
        </div>

        <p className="h2-meta" aria-live="polite">
          Today’s paper can grow to {dailyQuestionBudget(dailyMinutes)}{" "}
          questions a day at {dailyMinutes} minutes. Change it any time in
          Settings.
        </p>
      </div>

      {error ? (
        <p role="alert" className="student-error h2-exam-setup__error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
