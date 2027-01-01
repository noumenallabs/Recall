'use client';

import {useId, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui/Button';
import {Chip} from '../ui/Chip';
import {RadioGroup} from '../ui/RadioGroup';
import {SegmentedTabs} from '../ui/SegmentedTabs';
import {
  dailyQuestionBudget,
  isValidSittingDate,
  SITTING_DATE_RANGE_ERROR,
  type ExamKey,
} from '../../lib/onboarding';
import {ExamDateField} from './ExamDateField';
import {FocusSubjectsPicker} from './FocusSubjectsPicker';
import {
  sanitizeFocusSubjectsList,
  toFocusSubjectsPayload,
  type FocusSubject,
} from '../../lib/focus-subjects';
import {clearOfflineDailyPack} from '../../lib/offline-pack';
import {useStudentActions} from './actions-context';

const MINUTE_OPTIONS: readonly number[] = [30, 45, 60, 90, 120];
const DEFAULT_DAILY_MINUTES = 60;

export interface HomeExamSetupProps {
  today: string;
  initialExam?: ExamKey;
  initialTargetSitting?: string | null;
  initialDailyMinutes?: number;
  initialFocusSubjects?: readonly string[] | null;
  preview?: boolean;
}

export function HomeExamSetup({
  today,
  initialExam = 'neetpg',
  initialTargetSitting = null,
  initialDailyMinutes = DEFAULT_DAILY_MINUTES,
  initialFocusSubjects = null,
  preview = false,
}: HomeExamSetupProps) {
  const router = useRouter();
  const {actions: act} = useStudentActions();

  const headingId = useId();
  const examGroupLabelId = useId();
  const studyTimeLabelId = useId();
  const sittingSelectId = useId();
  const formId = useId();

  const [exam, setExam] = useState<ExamKey>(initialExam === 'inicet' ? 'inicet' : 'neetpg');
  const [targetSitting, setTargetSitting] = useState<string>(initialTargetSitting ?? '');
  const [dateError, setDateError] = useState<string | null>(null);
  const [dailyMinutes, setDailyMinutes] = useState<number>(
    Number.isFinite(initialDailyMinutes) && initialDailyMinutes >= 15
      ? Math.round(initialDailyMinutes)
      : DEFAULT_DAILY_MINUTES,
  );
  const [focusSubjects, setFocusSubjects] = useState<FocusSubject[]>(() =>
    sanitizeFocusSubjectsList(initialFocusSubjects),
  );
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (hidden) return null;

  function handleDateChange(nextValue: string): void {
    setTargetSitting(nextValue);
    if (nextValue === '' || isValidSittingDate(nextValue, today)) {
      setDateError(null);
    } else {
      setDateError(SITTING_DATE_RANGE_ERROR);
    }
  }

  async function handleSave(): Promise<void> {
    if (targetSitting !== '' && !isValidSittingDate(targetSitting, today)) {
      setDateError(SITTING_DATE_RANGE_ERROR);
      return;
    }
    setDateError(null);
    setSaving(true);
    setError(null);
    const result = await act.saveExamSetupAction({
      exam,
      targetSitting: targetSitting || null,
      dailyMinutes,
      focusSubjects: toFocusSubjectsPayload(focusSubjects),
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setHidden(true);
    if (!preview) {
      if (typeof window !== 'undefined') {
        let scope = 'default';
        try {
          scope = window.localStorage.getItem('recall.profile') || 'default';
        } catch {
          scope = 'default';
        }
        void clearOfflineDailyPack({scopeKey: scope});
      }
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
          <Button
            variant="secondary"
            aria-expanded={open}
            aria-controls={formId}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Close' : 'Set up'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => void handleDismiss()}
            disabled={saving}
          >
            Dismiss
          </Button>
        </div>
      </div>

      <div id={formId} className="h2-exam-setup__form" hidden={!open}>
        <div className="h2-exam-setup__row">
          <div className="h2-exam-setup__field">
            <span id={examGroupLabelId} className="ui-field__label">
              Exam
            </span>
            <SegmentedTabs
              mode="radiogroup"
              aria-labelledby={examGroupLabelId}
              value={exam}
              onChange={setExam}
              items={[
                {id: 'neetpg', label: 'NEET-PG (+4 / −1)', disabled: saving},
                {id: 'inicet', label: 'INI-CET (+1 / −⅓)', disabled: saving},
              ]}
            />
          </div>

          <ExamDateField
            id={sittingSelectId}
            label="Exam date"
            value={targetSitting}
            today={today}
            onChange={handleDateChange}
            error={dateError}
            disabled={saving}
          />
        </div>

        <div className="h2-exam-setup__footer">
          <div className="h2-exam-setup__field">
            <span id={studyTimeLabelId} className="ui-field__label">
              Daily study time
            </span>
            <RadioGroup
              options={MINUTE_OPTIONS}
              value={dailyMinutes}
              onChange={setDailyMinutes}
              disabled={saving}
              className="h2-exam-setup__chips"
              aria-labelledby={studyTimeLabelId}
            >
              {({option: minutes, checked, optionProps}) => (
                <Chip
                  key={minutes}
                  {...optionProps}
                  selected={checked}
                  disabled={saving}
                >
                  {minutes} min
                </Chip>
              )}
            </RadioGroup>
          </div>

          <FocusSubjectsPicker
            value={focusSubjects}
            onChange={setFocusSubjects}
            disabled={saving}
          />

          <Button
            variant="primary"
            className="h2-exam-setup__save"
            onClick={() => void handleSave()}
            loading={saving}
          >
            {saving ? 'Saving…' : 'Save plan'}
          </Button>
        </div>

        <p className="h2-meta" aria-live="polite">
          Today’s paper can grow to {dailyQuestionBudget(dailyMinutes)} questions a day at {dailyMinutes} minutes. Change it any time in Settings.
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
