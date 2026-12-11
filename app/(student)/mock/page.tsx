import {redirect} from 'next/navigation';
import {bankSet, requireStudent} from '../../../lib/traps';
import {MockExamFlow} from '../../../components/student/MockExamFlow';
import {EmptyState, LinkButton} from '../../../components/ui';

export const dynamic = 'force-dynamic';

/** Timed mock exam simulator supporting NEET-PG (5x36, +4/-1) and INI-CET (4x50, +1/-1/3). */
export default async function MockExamPage() {
  await requireStudent();
  const items = await bankSet(null, null, 'all');
  if (!items) redirect('/');

  if (items.length === 0) {
    return (
      <main className="student-main">
        <div className="student-stack">
          <h1 className="student-h1">Timed Mock Exam</h1>
          <EmptyState
            title="No mock questions available yet."
            body="Released questions from your bank will automatically populate timed mock simulations."
            action={<LinkButton href="/" variant="secondary">Back to home</LinkButton>}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="student-main">
      <MockExamFlow items={items} />
    </main>
  );
}
