import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {errorCode, progress, requireStudent, startDiagnostic} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {authConfig, verifiedUser} from '../../../lib/session';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {EmptyFocusScreen} from '../../../components/student/EmptyFocusScreen';

export const metadata: Metadata = {title: 'Baseline check'};

export const dynamic = 'force-dynamic';

export default async function DiagnosticPage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  await requireStudent();
  const cfg = authConfig();
  const user = await verifiedUser();
  const isAnonymous = Boolean(cfg?.guest && (user as {isAnonymous?: boolean} | null)?.isAnonymous === true);
  const canUpgradeEmail = isAnonymous && Boolean(cfg?.smtp);
  let set;
  try {
    set = await startDiagnostic('baseline');
  } catch (e) {
    if (errorCode(e) !== '55000') throw e;
    // A repeat Start is a return to Today once the guest has finished the baseline.
    const completed = Boolean((await progress())?.baseline?.finishedAt);
    if (completed && (await searchParams).from === 'start') redirect('/');
    return (
      <EmptyFocusScreen
        label="Baseline check"
        mode="diagnostic"
        title={completed ? "You’ve finished your baseline." : "No baseline questions are available yet."}
        body={completed ? "Visit your mark sheet or return to Today for more practice." : "Questions appear here after they finish review and are released."}
        actionHref="/progress"
        actionLabel="See your progress"
      />
    );
  }
  if (!set) throw new Error('Failed to load baseline diagnostic.');
  const answeredBefore = 'answeredBefore' in set && typeof set.answeredBefore === 'number'
    ? set.answeredBefore : set.total - set.items.length;
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <QuizFlow
        mode="diagnostic"
        items={set.items}
        answeredBefore={answeredBefore}
        showFirstNote={onboardingEnabled() && answeredBefore === 0}
        isAnonymous={isAnonymous}
        canUpgradeEmail={canUpgradeEmail}
      />
    </main>
  );
}
