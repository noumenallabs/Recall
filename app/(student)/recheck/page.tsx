import {redirect} from 'next/navigation';
import {errorCode, progress, requireStudent, startDiagnostic} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';
import {formatDay} from '../../../components/student/format';

export const dynamic = 'force-dynamic';

export default async function RecheckPage() {
  await requireStudent();
  const p = await progress();
  if (!p) redirect('/');
  let set;
  try {
    set = await startDiagnostic('recheck');
  } catch (e) {
    if (errorCode(e) !== '55000') throw e;
    const body = p.recheck?.finishedAt
      ? 'You’ve done your recheck. Your progress page compares it with your baseline.'
      : p.recheckOpensOn
        ? `It opens on ${formatDay(p.recheckOpensOn)}, 30 days after your baseline check.`
        : 'Take the baseline check first. The recheck asks the same questions 30 days later.';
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
  return (
    <main className="student-main">
      <QuizFlow
        mode="recheck"
        items={set.items}
        answeredBefore={set.total - set.items.length}
        baselineCorrect={p.baseline?.correct ?? null}
      />
    </main>
  );
}
