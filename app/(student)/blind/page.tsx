import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {blindSpots, requireStudent, savedItemIds} from '../../../lib/traps';
import {QuizFlow} from '../../../components/student/QuizFlow';
import {FocusHeader} from '../../../components/student/FocusHeader';
import {EmptyState, LinkButton} from '../../../components/ui';

export const metadata: Metadata = {title: 'Sure but wrong'};

export const dynamic = 'force-dynamic';

/** Blind spots: questions whose latest answer was "sure" and wrong, asked again. */
export default async function BlindSpotsPage() {
  await requireStudent();
  const [items, saved] = await Promise.all([blindSpots(20), savedItemIds().catch(() => null)]);
  if (!items) redirect('/');
  if (items.length === 0) {
    return (
      <main className="student-main">
        <div className="student-stack focus-session">
          <FocusHeader label="Sure but wrong" />
          <h1 className="student-h1">Nothing sure-but-wrong right now.</h1>
          <EmptyState
            title="Nothing you were sure of is wrong."
            body="When you answer a question sure and get it wrong, it appears here until you get it right."
            action={<LinkButton href="/" variant="secondary">Back to home</LinkButton>}
          />
        </div>
      </main>
    );
  }
  return (
    <main className="student-main">
      <QuizFlow mode="blind" items={items} initialSavedIds={saved ?? []} />
    </main>
  );
}
