import type {Metadata} from 'next';
import {notFound, redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import OnboardingFlow from '../../../components/student/OnboardingFlow';
import {
  examMeta,
  isValidSittingDate,
  onboardingEnabled,
  sanitizeNextPath,
  sittingMonthOptions,
  type ExamKey,
} from '../../../lib/onboarding';
import {
  finishOnboarding,
  onboardingState,
  requireStudent,
  saveOnboardingPaper,
} from '../../../lib/traps';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Set up Recall',
};

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function OnboardingPage({searchParams}: {searchParams: Search}) {
  if (!onboardingEnabled()) notFound();
  await requireStudent();

  const query = await searchParams;
  const state = await onboardingState();
  const nextPath = sanitizeNextPath(typeof query.next === 'string' ? query.next : null, '');

  const requestedStep = query.step === '1' ? 1 : query.step === '2' ? 2 : null;
  const initialStep: 1 | 2 = requestedStep ?? (state?.step === 2 ? 2 : 1);
  const initialExam: ExamKey = state?.exam === 'inicet' ? 'inicet' : 'neetpg';
  const initialTargetSitting = state?.targetSitting ?? null;

  const sittingOptions = sittingMonthOptions();
  const examMarks = {
    neetpg: examMeta('neetpg').marksLine,
    inicet: examMeta('inicet').marksLine,
  };

  async function savePaperAction(
    formData: FormData,
  ): Promise<{ok: true; step: 2} | {ok: false; message: string; field?: 'sitting'}> {
    'use server';
    const rawExam = String(formData.get('exam') ?? '');
    const exam: ExamKey = rawExam === 'inicet' ? 'inicet' : 'neetpg';
    const rawSitting = String(formData.get('targetSitting') ?? '').trim();
    const sitting = rawSitting ? rawSitting : null;

    if (sitting && !isValidSittingDate(sitting)) {
      return {
        ok: false,
        field: 'sitting',
        message: 'Pick a month from now to two years ahead.',
      };
    }

    try {
      const updated = await saveOnboardingPaper(exam, sitting);
      if (!updated) {
        return {ok: false, message: 'Couldn’t save. Check your connection and try again.'};
      }
      revalidatePath('/onboarding');
      revalidatePath('/settings');
      return {ok: true, step: 2};
    } catch {
      return {ok: false, message: 'Couldn’t save. Check your connection and try again.'};
    }
  }

  async function finishAction(
    formData: FormData,
  ): Promise<{ok: false; message: string} | void> {
    'use server';
    const rawIntent = String(formData.get('intent') ?? 'complete');
    const intent = rawIntent === 'skip' ? 'skip' : 'complete';
    const rawDest = String(formData.get('destination') ?? '/');
    const rawNext = formData.get('nextPath');
    const safeNext = sanitizeNextPath(typeof rawNext === 'string' ? rawNext : null, '');
    const destination =
      intent === 'skip'
        ? safeNext || '/'
        : sanitizeNextPath(rawDest, '/diagnostic?from=onboarding');

    try {
      const updated = await finishOnboarding(intent);
      if (!updated) {
        return {ok: false, message: 'Couldn’t save. Check your connection and try again.'};
      }
    } catch {
      return {ok: false, message: 'Couldn’t save. Check your connection and try again.'};
    }

    revalidatePath('/');
    revalidatePath('/onboarding');
    redirect(destination);
  }

  return (
    <main>
      <OnboardingFlow
        initialStep={initialStep}
        initialExam={initialExam}
        initialTargetSitting={initialTargetSitting}
        sittingOptions={sittingOptions}
        examMarks={examMarks}
        nextPath={nextPath || null}
        savePaperAction={savePaperAction}
        finishAction={finishAction}
      />
    </main>
  );
}
