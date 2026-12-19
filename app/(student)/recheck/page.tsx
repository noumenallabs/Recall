import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {errorCode, progress, requireStudent, savedItemIds, startDiagnostic} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';
import {formatOpensAt} from '../../../components/student/format';

export const metadata: Metadata = {title: 'Day-30 recheck'};

export const dynamic = 'force-dynamic';

export default async function RecheckPage() {
  await requireStudent();
  let set;
  try {
    set = await startDiagnostic('recheck');
  } catch (e) {
    if (errorCode(e) !== '55000') throw e;
    const p = await progress();
    if (!p) redirect('/');
    const body = p.recheck?.finishedAt
      ? 'You’ve done your recheck. Your progress page compares it with your baseline.'
      : p.recheckOpensAt
        ? `It opens at ${formatOpensAt(p.recheckOpensAt)}, 30 days after you finished your baseline.`
        : 'Take the baseline check first. After 30 days, recheck the exact versions still available.';
    return (
      <main className="student-main">
        <div className="student-stack focus-session">
          <FocusHeader label="Day-30 recheck" />
          <h1 className="student-h1">Day-30 recheck</h1>
          <EmptyState
            title="The recheck isn’t open."
            body={body}
            action={<LinkButton href="/progress" variant="secondary">See your progress</LinkButton>}
          />
        </div>
      </main>
    );
  }
  if (!set) redirect('/');
  const saved = await savedItemIds().catch(() => null);
  return (
    <main className="student-main">
      <QuizFlow
        mode="recheck"
        items={set.items}
        initialSavedIds={saved ?? []}
        answeredBefore={set.answeredBefore}
      />
    </main>
  );
}
