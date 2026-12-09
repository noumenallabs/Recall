import {redirect} from 'next/navigation';
import {daily, requireStudent} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';

export const dynamic = 'force-dynamic';

export default async function PracticePage() {
  await requireStudent();
  const set = await daily();
  if (!set) redirect('/');
  if (set.items.length === 0 && set.doneToday === 0) {
    return (
      <main className="student-main">
        <div className="student-stack focus-session">
          <FocusHeader label="Today’s practice" />
          <h1 className="student-h1">Today’s practice</h1>
          <EmptyState
            title="Nothing to practise right now."
            body="New questions appear once they pass review, and questions you’ve answered come back when they’re due."
            action={<LinkButton href="/" variant="secondary">Back to today</LinkButton>}
          />
        </div>
      </main>
    );
  }
  return (
    <main className="student-main">
      <QuizFlow mode="daily" items={set.items} answeredBefore={set.doneToday} />
    </main>
  );
}
