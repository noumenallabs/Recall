import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {errorCode, progress, requireStudent, savedItemIds, startDiagnostic} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';

export const metadata: Metadata = {title: 'Baseline check'};

export const dynamic = 'force-dynamic';

export default async function DiagnosticPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  await requireStudent();
  let set;
  try {
    set = await startDiagnostic('baseline');
  } catch (e) {
    if (errorCode(e) !== '55000') throw e;
    // A repeat Start is a return to Today once the guest has finished the baseline.
    const completed = Boolean((await progress())?.baseline?.finishedAt);
    if (completed && (await searchParams).from === 'start') redirect('/');
    return (
      <main className="student-main">
        <div className="student-stack focus-session">
          <FocusHeader label="Baseline check" mode="diagnostic" />
          <h1 className="student-h1">Baseline check</h1>
          <EmptyState
            title={completed ? "You’ve finished your baseline." : "No baseline questions are available yet."}
            body={completed ? "Visit your mark sheet or return to Today for more practice." : "Questions appear here after they finish review and are released."}
            action={<LinkButton href="/progress" variant="secondary">See your progress</LinkButton>}
          />
        </div>
      </main>
    );
  }
  if (!set) redirect('/');
  const saved = await savedItemIds().catch(() => null);
  const answeredBefore = 'answeredBefore' in set && typeof set.answeredBefore === 'number'
    ? set.answeredBefore : set.total - set.items.length;
  return (
    <main className="student-main">
      <QuizFlow
        mode="diagnostic"
        items={set.items}
        initialSavedIds={saved ?? []}
        answeredBefore={answeredBefore}
        showFirstNote={onboardingEnabled() && answeredBefore === 0}
      />
    </main>
  );
}
