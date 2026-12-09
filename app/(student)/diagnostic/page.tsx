import {redirect} from 'next/navigation';
import {errorCode, requireStudent, startDiagnostic} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';

export const dynamic = 'force-dynamic';

export default async function DiagnosticPage() {
  await requireStudent();
  let set;
  try {
    set = await startDiagnostic('baseline');
  } catch (e) {
    if (errorCode(e) !== '55000') throw e;
    // Finished already, or nothing has been released yet.
    return (
      <main className="student-main">
        <div className="student-stack focus-session">
          <FocusHeader label="Baseline check" />
          <h1 className="student-h1">Baseline check</h1>
          <EmptyState
            title="There’s no baseline check to take."
            body="Either you’ve finished it already, or no questions have passed review yet."
            action={<LinkButton href="/progress" variant="secondary">See your progress</LinkButton>}
          />
        </div>
      </main>
    );
  }
  if (!set) redirect('/');
  return (
    <main className="student-main">
      <QuizFlow mode="diagnostic" items={set.items} answeredBefore={set.total - set.items.length} />
    </main>
  );
}
