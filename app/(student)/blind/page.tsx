import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {blindSpots, requireStudent} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {EmptyFocusScreen} from '../../../components/student/EmptyFocusScreen';

export const metadata: Metadata = {title: 'Sure but wrong'};

export const dynamic = 'force-dynamic';

/** Blind spots: questions whose latest answer was "sure" and wrong, asked again. */
export default async function BlindSpotsPage() {
  await requireStudent();
  const items = await blindSpots(20);
  if (!items) redirect('/');
  if (items.length === 0) {
    return (
      <EmptyFocusScreen
        label="Sure but wrong"
        heading="Nothing sure-but-wrong right now."
        title="Nothing you were sure of is wrong."
        body="When you answer a question sure and get it wrong, it appears here until you get it right."
        actionHref="/"
        actionLabel="Back to home"
      />
    );
  }
  return (
    <main className="student-main">
      <QuizFlow mode="blind" items={items} />
    </main>
  );
}
