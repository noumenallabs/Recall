'use client';

import React, {useCallback, useEffect, useId, useRef, useState, useTransition} from 'react';
import Link from 'next/link';
import {OnboardingPaperPlate} from '../svg/OnboardingArt';
import {Chip} from '../ui/Chip';
import {RadioGroup} from '../ui/RadioGroup';
import {
  daysUntilSittingDate,
  isValidSittingDate,
  SITTING_DATE_RANGE_ERROR,
  type ExamKey,
} from '../../lib/onboarding';
import {ExamDateField} from './ExamDateField';
import {FocusSubjectsPicker} from './FocusSubjectsPicker';
import {sanitizeFocusSubjectsList, type FocusSubject} from '../../lib/focus-subjects';

/** Where the one setup screen can send a new student. */
export type OnboardingDestination = '/' | '/log';

const PRACTICE_DESTINATION: OnboardingDestination = '/';
const LOG_DESTINATION: OnboardingDestination = '/log';

export type SetupResult = {ok: false; message: string; field?: 'sitting'} | void;

export type OnboardingFlowProps = {
  initialExam: ExamKey;
  initialTargetSitting: string | null;
  initialDailyMinutes?: number;
  initialFocusSubjects?: readonly string[] | null;
  /** @deprecated No longer needed; bounds come from `sittingDateBounds()`. */
  sittingOptions?: {value: string; label: string}[];
  examMarks: {neetpg: string; inicet: string};
  nextPath?: string | null;
  preview?: boolean;
  /** Questions in the baseline, from the server (at most 20, fewer when the bank is small). */
  baselineCount?: number;
  /**
   * One action for the whole setup: saves exam, target date and daily study budget, marks setup done, then redirects.
   * Form fields: exam, targetSitting, dailyMinutes, destination, intent ('complete' | 'skip'), nextPath.
   */
  setupAction: (formData: FormData) => Promise<SetupResult>;
};

const ONBOARDING_DRAFT_KEY = 'recall:onboarding:v1';
const SAVE_ERROR_COPY = 'Couldn’t save. Check your connection and try again.';
const DAILY_MINUTE_OPTIONS: readonly number[] = [30, 45, 60, 90, 120];

type StoredDraft = {
  exam: ExamKey;
  targetSitting: string | null;
  dailyMinutes?: number;
  focusSubjects?: FocusSubject[];
};

function readDraft(): StoredDraft | null {
  try {
    const raw = window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Record<string, unknown>;
    if (candidate.exam !== 'neetpg' && candidate.exam !== 'inicet') return null;
    const targetSitting = typeof candidate.targetSitting === 'string' ? candidate.targetSitting : null;
    const dailyMinutes =
      typeof candidate.dailyMinutes === 'number' && DAILY_MINUTE_OPTIONS.includes(candidate.dailyMinutes)
        ? candidate.dailyMinutes
        : undefined;
    const focusSubjects = Array.isArray(candidate.focusSubjects)
      ? sanitizeFocusSubjectsList(candidate.focusSubjects)
      : undefined;
    return {exam: candidate.exam, targetSitting, dailyMinutes, focusSubjects};
  } catch {
    return null;
  }
}

function writeDraft(draft: StoredDraft): void {
  try {
    window.sessionStorage.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage may be unavailable.
  }
}

function clearDraft(): void {
  try {
    window.sessionStorage.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    // Storage may be unavailable.
  }
}

/**
 * Setup is one screen: pick the exam (and, optionally, the exam date), then start the
 * baseline. Logging a grand test first and skipping setup are quiet secondary paths.
 */
export default function OnboardingFlow({
  initialExam,
  initialTargetSitting,
  initialDailyMinutes = 60,
  initialFocusSubjects = null,
  examMarks,
  nextPath = null,
  preview = false,
  baselineCount = 20,
  setupAction,
}: OnboardingFlowProps) {
  const [hydrated, setHydrated] = useState(false);
  const [exam, setExam] = useState<ExamKey>(initialExam);
  const [targetSitting, setTargetSitting] = useState<string>(initialTargetSitting ?? '');
  const [dailyMinutes, setDailyMinutes] = useState<number>(
    DAILY_MINUTE_OPTIONS.includes(initialDailyMinutes) ? initialDailyMinutes : 60,
  );
  const [focusSubjects, setFocusSubjects] = useState<FocusSubject[]>(() =>
    sanitizeFocusSubjectsList(initialFocusSubjects),
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sittingError, setSittingError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const lastSubmitRef = useRef<{destination: OnboardingDestination; intent: 'complete' | 'skip'}>({
    destination: PRACTICE_DESTINATION,
    intent: 'complete',
  });

  const sittingSelectId = useId();
  const minutesLabelId = useId();
  const examGroupLabelId = useId();
  const ctaHintId = useId();
  const rawDaysLeft = targetSitting ? daysUntilSittingDate(targetSitting) : null;
  const daysLeft = rawDaysLeft !== null && rawDaysLeft >= 0 ? rawDaysLeft : null;

  useEffect(() => {
    setHydrated(true);
    if (preview) return;
    const draft = readDraft();
    if (draft) {
      setExam(draft.exam);
      if (draft.targetSitting !== null) {
        setTargetSitting(draft.targetSitting);
      }
      if (draft.dailyMinutes) {
        setDailyMinutes(draft.dailyMinutes);
      }
      if (draft.focusSubjects) {
        setFocusSubjects(draft.focusSubjects);
      }
    }
  }, [preview]);

  useEffect(() => {
    if (!hydrated || preview) return;
    writeDraft({exam, targetSitting: targetSitting || null, dailyMinutes, focusSubjects});
  }, [hydrated, preview, exam, targetSitting, dailyMinutes, focusSubjects]);

  const validateSitting = useCallback((value: string): boolean => {
    if (!value) return true;
    return isValidSittingDate(value);
  }, []);

  const run = useCallback(
    (destination: OnboardingDestination, intent: 'complete' | 'skip') => {
      lastSubmitRef.current = {destination, intent};
      setSaveError(null);
      if (intent === 'complete' && !validateSitting(targetSitting)) {
        setSittingError(SITTING_DATE_RANGE_ERROR);
        return;
      }
      setSittingError(null);
      if (preview) return;

      const formData = new FormData();
      formData.set('exam', exam);
      formData.set('targetSitting', targetSitting);
      formData.set('dailyMinutes', String(dailyMinutes));
      for (const subject of focusSubjects) {
        formData.append('focusSubjects', subject);
      }
      formData.set('destination', destination);
      formData.set('intent', intent);
      if (nextPath) formData.set('nextPath', nextPath);

      startTransition(async () => {
        try {
          clearDraft();
          const result = await setupAction(formData);
          if (result && !result.ok) {
            if (result.field === 'sitting') setSittingError(result.message || SITTING_DATE_RANGE_ERROR);
            else setSaveError(result.message || SAVE_ERROR_COPY);
          }
        } catch (error) {
          // A server-side redirect surfaces here as a thrown navigation signal; let it through.
          if (error && typeof error === 'object' && 'digest' in error) throw error;
          setSaveError(SAVE_ERROR_COPY);
        }
      });
    },
    [dailyMinutes, exam, focusSubjects, nextPath, preview, setupAction, targetSitting, validateSitting],
  );

  const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter =
      event.nativeEvent.submitter instanceof HTMLButtonElement ? event.nativeEvent.submitter : null;
    const intent = submitter?.name === 'intent' && submitter.value === 'skip' ? 'skip' : 'complete';
    const destination =
      submitter?.name === 'destination' && submitter.value === LOG_DESTINATION
        ? LOG_DESTINATION
        : PRACTICE_DESTINATION;
    run(destination, intent);
  };

  const handleRetry = () => {
    run(lastSubmitRef.current.destination, lastSubmitRef.current.intent);
  };

  const examChoices: readonly {value: ExamKey; label: string; marks: string}[] = [
    {value: 'neetpg', label: 'NEET-PG', marks: examMarks.neetpg},
    {value: 'inicet', label: 'INI-CET', marks: examMarks.inicet},
  ];

  return (
    <div className="onboard onboard--step1">
      <div className="onboard__shell">
        <form
          method="post"
          action="/onboarding/submit"
          onSubmit={handleSubmit}
          className="onboard__controls"
          noValidate
        >
          {nextPath ? <input type="hidden" name="nextPath" value={nextPath} /> : null}

          <div>
            <h1 tabIndex={-1} className="onboard__heading" id={examGroupLabelId}>
              Which exam are you sitting?
            </h1>
            <p className="onboard__subline">This sets the marking on your practice and mocks.</p>
          </div>

          <div
            className="onboard__choices"
            role={hydrated ? 'group' : 'radiogroup'}
            aria-labelledby={examGroupLabelId}
          >
            {examChoices.map((choice) => {
              const isSelected = exam === choice.value;
              if (!hydrated) {
                return (
                  <label
                    key={choice.value}
                    className="onboard-card"
                    data-selected={isSelected ? 'true' : 'false'}
                  >
                    <input
                      type="radio"
                      name="exam"
                      value={choice.value}
                      defaultChecked={isSelected}
                      className="sr-only"
                    />
                    <span className="onboard-card__title">{choice.label}</span>
                    <span className="onboard-card__meta">{choice.marks}</span>
                  </label>
                );
              }

              return (
                <React.Fragment key={choice.value}>
                  <input
                    type="radio"
                    name="exam"
                    value={choice.value}
                    checked={isSelected}
                    readOnly
                    hidden
                    aria-hidden="true"
                    tabIndex={-1}
                  />
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    data-selected={isSelected ? 'true' : 'false'}
                    onClick={() => {
                      setExam(choice.value);
                      setSaveError(null);
                    }}
                    className="onboard-card"
                  >
                    <span className="onboard-card__title">{choice.label}</span>
                    <span className="onboard-card__meta">{choice.marks}</span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          <ExamDateField
            id={sittingSelectId}
            label="Exam date"
            name="targetSitting"
            value={targetSitting}
            onChange={(nextVal) => {
              setTargetSitting(nextVal);
              setSittingError(validateSitting(nextVal) ? null : SITTING_DATE_RANGE_ERROR);
            }}
            hint={
              hydrated && daysLeft !== null
                ? `${daysLeft.toLocaleString('en-IN')} ${daysLeft === 1 ? 'day' : 'days'} left. Builds your daily review and new-question split.`
                : 'Optional. Leave it blank if you’re not sure yet — you can set or change it any time in Settings or Mark sheet.'
            }
            error={sittingError}
            className="onboard__field"
          />

          <div className="onboard__field">
            <span id={minutesLabelId} className="onboard__label">
              Daily study budget
            </span>
            <input type="hidden" name="dailyMinutes" value={dailyMinutes} />
            <RadioGroup
              options={DAILY_MINUTE_OPTIONS}
              value={dailyMinutes}
              onChange={setDailyMinutes}
              className="student-chips"
              aria-labelledby={minutesLabelId}
            >
              {({option: minutes, checked, optionProps}) => (
                <Chip
                  key={minutes}
                  {...optionProps}
                  selected={checked}
                  showCheck={false}
                  data-selected={checked ? 'true' : 'false'}
                >
                  {minutes} min
                </Chip>
              )}
            </RadioGroup>
          </div>

          <div className="onboard__field">
            <FocusSubjectsPicker
              value={focusSubjects}
              onChange={setFocusSubjects}
              inputName="focusSubjects"
              hydrated={hydrated}
              disabled={isPending}
            />
          </div>

          <div className="onboard__actions">
            {saveError ? (
              <div role="alert" className="onboard__error-row">
                <p className="onboard__error">{saveError}</p>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="onboard__link"
                  disabled={isPending}
                >
                  Try again
                </button>
              </div>
            ) : null}
            <button
              type="submit"
              name="destination"
              value={PRACTICE_DESTINATION}
              className="onboard__cta"
              aria-describedby={ctaHintId}
              disabled={isPending}
            >
              {nextPath ? 'Save' : 'Save and continue'}
            </button>
            {nextPath ? (
              <div className="onboard__secondary">
                <Link href={nextPath} className="onboard__skip">Cancel</Link>
              </div>
            ) : (
            <>
            <p id={ctaHintId} className="onboard__hint onboard__hint--center">
              Saves your plan. Today’s paper and an optional {baselineCount}-question baseline are on Home.
            </p>
            <div className="onboard__secondary">
              <button
                type="submit"
                name="destination"
                value={LOG_DESTINATION}
                className="onboard__link"
                disabled={isPending}
              >
                Just took a grand test? Log your misses first
              </button>
              <button
                type="submit"
                name="intent"
                value="skip"
                className="onboard__skip"
                disabled={isPending}
              >
                Skip setup
              </button>
            </div>
            </>
            )}
          </div>
        </form>

        <aside className="onboard__plate" aria-hidden="true">
          <OnboardingPaperPlate exam={exam} targetSitting={targetSitting || null} decorative />
        </aside>
      </div>
    </div>
  );
}
