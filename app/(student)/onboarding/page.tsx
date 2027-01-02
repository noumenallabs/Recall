import type {Metadata} from 'next';
import {notFound, redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import OnboardingFlow from '../../../components/student/OnboardingFlow';
import {
  examMeta,
  isValidSittingDate,
  onboardingEnabled,
  sanitizeNextPath,
  SITTING_DATE_RANGE_ERROR,
  type ExamKey,
} from '../../../lib/onboarding';
import {
  bankSubjects,
  finishOnboarding,
  onboardingState,
  runAsStudent,
  saveOnboardingPaper,
} from '../../../lib/traps';
import {normalizeFocusSubjects} from '../../../lib/focus-subjects';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Set up',
};

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function OnboardingPage({searchParams}: {searchParams: Search}) {
  if (!onboardingEnabled()) notFound();

  const query = await searchParams;
  const [state, subjects] = await Promise.all([runAsStudent(() => onboardingState()), bankSubjects().catch(() => null)]);
  // The baseline takes up to 20 published questions, spread across subjects.
  const bankTotal = (subjects ?? []).reduce((n, s) => n + s.total, 0);
  const baselineCount = subjects && bankTotal > 0 ? Math.min(20, bankTotal) : 20;
  const nextPath = sanitizeNextPath(typeof query.next === 'string' ? query.next : null, '');

  const initialExam: ExamKey = state?.exam === 'inicet' ? 'inicet' : 'neetpg';
  const initialTargetSitting = state?.targetSitting ?? null;
  const initialDailyMinutes = state?.dailyMinutes ?? 60;
  const initialFocusSubjects = state?.focusSubjects ?? null;

  const examMarks = {
    neetpg: examMeta('neetpg').marksLine,
    inicet: examMeta('inicet').marksLine,
  };

  // One screen, one action: save exam, target date and daily study budget, mark setup done, then
  // go to Home (or the log). Opened from Settings with
  // ?next=, it saves and returns there. Works as a plain form post with JavaScript off.
  async function setupAction(
    formData: FormData,
  ): Promise<{ok: false; message: string; field?: 'sitting'} | void> {
    'use server';
    const saveError = 'Couldn’t save. Check your connection and try again.';
    const intent = String(formData.get('intent') ?? 'complete') === 'skip' ? 'skip' : 'complete';
    const rawNext = formData.get('nextPath');
    const safeNext = sanitizeNextPath(typeof rawNext === 'string' ? rawNext : null, '');

    if (intent === 'complete') {
      const exam: ExamKey = String(formData.get('exam') ?? '') === 'inicet' ? 'inicet' : 'neetpg';
      const rawSitting = String(formData.get('targetSitting') ?? '').trim();
      const sitting = rawSitting ? rawSitting : null;
      if (sitting && !isValidSittingDate(sitting)) {
        return {ok: false, field: 'sitting', message: SITTING_DATE_RANGE_ERROR};
      }
      const rawMinutes = Number(formData.get('dailyMinutes'));
      const dailyMinutes =
        Number.isInteger(rawMinutes) && rawMinutes >= 15 && rawMinutes <= 360 ? rawMinutes : 60;
      const rawFocus = formData
        .getAll('focusSubjects')
        .filter((v): v is string => typeof v === 'string' && v.trim() !== '');
      const checkedFocus = normalizeFocusSubjects(rawFocus);
      if (!checkedFocus.ok) {
        return {ok: false, message: checkedFocus.message};
      }
      try {
        if (!(await saveOnboardingPaper(exam, sitting, dailyMinutes, checkedFocus.subjects))) {
          return {ok: false, message: saveError};
        }
      } catch {
        return {ok: false, message: saveError};
      }
    }

    const rawDest = String(formData.get('destination') ?? '');
    const destination =
      safeNext
        ? safeNext
        : rawDest === '/log' && intent !== 'skip'
          ? '/log'
          : '/';

    try {
      if (!(await finishOnboarding(intent))) return {ok: false, message: saveError};
    } catch {
      return {ok: false, message: saveError};
    }

    revalidatePath('/');
    revalidatePath('/practice');
    revalidatePath('/onboarding');
    revalidatePath('/progress');
    revalidatePath('/settings');
    redirect(destination);
  }

  return (
    <main id="main-content" tabIndex={-1}>
      <OnboardingFlow
        initialExam={initialExam}
        initialTargetSitting={initialTargetSitting}
        initialDailyMinutes={initialDailyMinutes}
        initialFocusSubjects={initialFocusSubjects}
        examMarks={examMarks}
        nextPath={nextPath || null}
        baselineCount={baselineCount}
        setupAction={setupAction}
      />
    </main>
  );
}
