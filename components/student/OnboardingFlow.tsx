'use client';

import React, {useCallback, useEffect, useId, useRef, useState, useTransition} from 'react';
import Link from 'next/link';
import {OnboardingPaperPlate} from '../svg/OnboardingArt';
import type {ExamKey} from '../../lib/onboarding';

export type OnboardingDestination = '/diagnostic?from=onboarding' | '/log' | '/';

export type OnboardingFlowProps = {
  initialStep: 1 | 2;
  initialExam: ExamKey;
  initialTargetSitting: string | null;
  sittingOptions: {value: string; label: string}[];
  examMarks: {neetpg: string; inicet: string};
  nextPath?: string | null;
  preview?: boolean;
  savePaperAction: (
    formData: FormData,
  ) => Promise<{ok: true; step: 2} | {ok: false; message: string; field?: 'sitting'}>;
  finishAction: (formData: FormData) => Promise<{ok: false; message: string} | void>;
};

export const ONBOARDING_DRAFT_KEY = 'recall:onboarding:v1';
const SAVE_ERROR_COPY = 'Couldn’t save. Check your connection and try again.';
const SITTING_RANGE_ERROR_COPY = 'Pick a month from now to two years ahead.';

type StoredDraft = {
  exam: ExamKey;
  targetSitting: string | null;
};

type StartOption = {
  id: 'baseline' | 'gt' | 'today';
  title: string;
  description: string;
  badge?: string;
  destination: OnboardingDestination;
};

const START_OPTIONS: readonly StartOption[] = [
  {
    id: 'baseline',
    title: 'Baseline check',
    badge: 'Suggested',
    description: '20 questions, one per subject. You can pause after 3.',
    destination: '/diagnostic?from=onboarding',
  },
  {
    id: 'gt',
    title: 'Log a grand test',
    description: 'Add the answers you got wrong without flagging them.',
    destination: '/log',
  },
  {
    id: 'today',
    title: 'Today',
    description: 'Go straight to today’s set of 20.',
    destination: '/',
  },
] as const;

function readDraft(): StoredDraft | null {
  try {
    const raw = window.sessionStorage.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Record<string, unknown>;
    if (candidate.exam !== 'neetpg' && candidate.exam !== 'inicet') return null;
    const targetSitting = typeof candidate.targetSitting === 'string' ? candidate.targetSitting : null;
    return {exam: candidate.exam, targetSitting};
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

export default function OnboardingFlow({
  initialStep,
  initialExam,
  initialTargetSitting,
  sittingOptions,
  examMarks,
  nextPath = null,
  preview = false,
  savePaperAction,
  finishAction,
}: OnboardingFlowProps) {
  const [hydrated, setHydrated] = useState(false);
  const [step, setStep] = useState<1 | 2>(initialStep);
  const [exam, setExam] = useState<ExamKey>(initialExam);
  const [targetSitting, setTargetSitting] = useState<string>(initialTargetSitting ?? '');
  const [destination, setDestination] = useState<OnboardingDestination>('/diagnostic?from=onboarding');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sittingError, setSittingError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState<string>('');
  const [isPending, startTransition] = useTransition();

  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const previousStepRef = useRef<1 | 2>(initialStep);
  const lastActionRef = useRef<'paper' | 'finish' | 'skip' | null>(null);

  const sittingSelectId = useId();
  const sittingHintId = useId();
  const sittingErrorId = useId();
  const examGroupLabelId = useId();
  const startGroupLabelId = useId();

  useEffect(() => {
    setHydrated(true);
    if (preview) return;
    const draft = readDraft();
    if (draft) {
      setExam(draft.exam);
      if (draft.targetSitting !== null) {
        setTargetSitting(draft.targetSitting);
      }
    }
  }, [preview]);

  useEffect(() => {
    if (!hydrated || preview) return;
    writeDraft({exam, targetSitting: targetSitting || null});
  }, [hydrated, preview, exam, targetSitting]);

  useEffect(() => {
    if (previousStepRef.current === step) return;
    previousStepRef.current = step;
    setStatusAnnouncement(
      step === 1
        ? 'Step 1 of 2: Which exam are you sitting?'
        : 'Step 2 of 2: Where do you want to start?',
    );
    headingRef.current?.focus();
  }, [step]);

  const validateSitting = useCallback(
    (value: string): boolean => {
      if (!value) return true;
      return sittingOptions.some((opt) => opt.value === value);
    },
    [sittingOptions],
  );

  const runSavePaper = useCallback(
    (formData: FormData) => {
      const selectedSitting = String(formData.get('targetSitting') ?? '');
      if (!validateSitting(selectedSitting)) {
        setSittingError(SITTING_RANGE_ERROR_COPY);
        setSaveError(null);
        return;
      }

      setSittingError(null);
      setSaveError(null);
      lastActionRef.current = 'paper';

      if (preview) {
        setStep(2);
        return;
      }

      startTransition(async () => {
        try {
          const result = await savePaperAction(formData);
          if (result.ok) {
            setStep(result.step);
            return;
          }
          if (result.field === 'sitting') {
            setSittingError(result.message || SITTING_RANGE_ERROR_COPY);
          } else {
            setSaveError(result.message || SAVE_ERROR_COPY);
          }
        } catch {
          setSaveError(SAVE_ERROR_COPY);
        }
      });
    },
    [preview, savePaperAction, validateSitting],
  );

  const runFinish = useCallback(
    (formData: FormData, intent: 'complete' | 'skip') => {
      setSaveError(null);
      lastActionRef.current = intent === 'skip' ? 'skip' : 'finish';

      if (preview) {
        return;
      }

      startTransition(async () => {
        try {
          clearDraft();
          const result = await finishAction(formData);
          if (result && !result.ok) {
            setSaveError(result.message || SAVE_ERROR_COPY);
          }
        } catch {
          setSaveError(SAVE_ERROR_COPY);
        }
      });
    },
    [finishAction, preview],
  );

  const handleStep1Submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set('exam', exam);
    formData.set('targetSitting', targetSitting);
    if (nextPath) formData.set('nextPath', nextPath);
    runSavePaper(formData);
  };

  const handleStep2Submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set('intent', 'complete');
    formData.set('destination', destination);
    if (nextPath) formData.set('nextPath', nextPath);
    runFinish(formData, 'complete');
  };

  const handleSkipSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    formData.set('intent', 'skip');
    formData.set('destination', '/');
    if (nextPath) formData.set('nextPath', nextPath);
    runFinish(formData, 'skip');
  };

  const handleRetry = () => {
    const fd = new FormData();
    if (nextPath) fd.set('nextPath', nextPath);

    if (lastActionRef.current === 'skip') {
      fd.set('intent', 'skip');
      fd.set('destination', '/');
      runFinish(fd, 'skip');
      return;
    }

    if (lastActionRef.current === 'finish' || step === 2) {
      fd.set('intent', 'complete');
      fd.set('destination', destination);
      runFinish(fd, 'complete');
      return;
    }

    fd.set('exam', exam);
    fd.set('targetSitting', targetSitting);
    runSavePaper(fd);
  };

  const handleBackToStep1 = () => {
    setSaveError(null);
    setSittingError(null);
    setStep(1);
  };

  const examChoices: readonly {value: ExamKey; label: string; marks: string}[] = [
    {value: 'neetpg', label: 'NEET-PG', marks: examMarks.neetpg},
    {value: 'inicet', label: 'INI-CET', marks: examMarks.inicet},
  ];

  // Raw Server Action references on <form action> keep progressive enhancement working with JS off.
  const noJsSavePaperAction = savePaperAction as unknown as (formData: FormData) => Promise<void>;
  const noJsFinishAction = finishAction as unknown as (formData: FormData) => Promise<void>;

  return (
    <div className={`onboard ${step === 1 ? 'onboard--step1' : 'onboard--step2'}`}>
      <p role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </p>

      <header className="onboard__topbar">
        <span className="onboard__step">{step === 1 ? 'Step 1 of 2' : 'Step 2 of 2'}</span>
        <form method="post" action={noJsFinishAction} onSubmit={handleSkipSubmit}>
          <input type="hidden" name="intent" value="skip" />
          <input type="hidden" name="destination" value="/" />
          {nextPath ? <input type="hidden" name="nextPath" value={nextPath} /> : null}
          <button type="submit" className="onboard__skip" disabled={isPending}>
            Skip to Today
          </button>
        </form>
      </header>

      {step === 1 ? (
        <div className="onboard__shell">
          <form
            method="post"
            action={noJsSavePaperAction}
            onSubmit={handleStep1Submit}
            className="onboard__controls"
            noValidate
          >
            {nextPath ? <input type="hidden" name="nextPath" value={nextPath} /> : null}

            <div>
              <h1 ref={headingRef} tabIndex={-1} className="onboard__heading" id={examGroupLabelId}>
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

            <div className="onboard__field">
              <label htmlFor={sittingSelectId} className="onboard__label">
                Month of your sitting (optional)
              </label>
              <select
                id={sittingSelectId}
                name="targetSitting"
                value={targetSitting}
                onChange={(event) => {
                  const nextVal = event.target.value;
                  setTargetSitting(nextVal);
                  setSittingError(validateSitting(nextVal) ? null : SITTING_RANGE_ERROR_COPY);
                }}
                aria-describedby={sittingError ? `${sittingHintId} ${sittingErrorId}` : sittingHintId}
                aria-invalid={sittingError ? true : undefined}
                className="onboard__input"
              >
                <option value="">Choose a month</option>
                {sittingOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p id={sittingHintId} className="onboard__hint">
                Leave it blank if you’re not sure yet.
              </p>
              {sittingError ? (
                <p id={sittingErrorId} role="alert" className="onboard__error">
                  {sittingError}
                </p>
              ) : null}
            </div>

            <p className="onboard__footnote">
              Started on another browser? Guest progress stays in that browser.
            </p>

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
              <button type="submit" className="onboard__cta" disabled={isPending}>
                Continue
              </button>
            </div>
          </form>

          <aside className="onboard__plate" aria-hidden="true">
            <OnboardingPaperPlate exam={exam} targetSitting={targetSitting || null} decorative />
          </aside>
        </div>
      ) : (
        <div className="onboard__shell">
          <form
            method="post"
            action={noJsFinishAction}
            onSubmit={handleStep2Submit}
            className="onboard__controls"
          >
            <input type="hidden" name="intent" value="complete" />
            {nextPath ? <input type="hidden" name="nextPath" value={nextPath} /> : null}

            <h1 ref={headingRef} tabIndex={-1} className="onboard__heading" id={startGroupLabelId}>
              Where do you want to start?
            </h1>

            <div
              className="onboard__choices"
              role={hydrated ? 'group' : 'radiogroup'}
              aria-labelledby={startGroupLabelId}
            >
              {START_OPTIONS.map((option) => {
                const isSelected = destination === option.destination;
                if (!hydrated) {
                  return (
                    <label
                      key={option.id}
                      className="onboard-card"
                      data-selected={isSelected ? 'true' : 'false'}
                    >
                      <input
                        type="radio"
                        name="destination"
                        value={option.destination}
                        defaultChecked={isSelected}
                        className="sr-only"
                      />
                      <span className="onboard-card__header">
                        <span className="onboard-card__title">{option.title}</span>
                        {option.badge ? <span className="onboard-card__tag">{option.badge}</span> : null}
                      </span>
                      <span className="onboard-card__meta">{option.description}</span>
                    </label>
                  );
                }

                return (
                  <React.Fragment key={option.id}>
                    <input
                      type="radio"
                      name="destination"
                      value={option.destination}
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
                        setDestination(option.destination);
                        setSaveError(null);
                      }}
                      className="onboard-card"
                    >
                      <span className="onboard-card__header">
                        <span className="onboard-card__title">{option.title}</span>
                        {option.badge ? <span className="onboard-card__tag">{option.badge}</span> : null}
                      </span>
                      <span className="onboard-card__meta">{option.description}</span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            <div className="onboard__actions">
              <div className="onboard__secondary-row">
                {hydrated ? (
                  <button
                    type="button"
                    onClick={handleBackToStep1}
                    className="onboard__skip"
                    disabled={isPending}
                  >
                    Back
                  </button>
                ) : (
                  <Link href="/onboarding?step=1" className="onboard__link">
                    Back
                  </Link>
                )}

                <Link href="/guide?from=onboarding" className="onboard__link">
                  See how Recall works
                </Link>
              </div>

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

              <button type="submit" className="onboard__cta" disabled={isPending}>
                Start
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
