import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {mockResult, requireStudent} from '../../../../../lib/traps';
import {MockScoreReport} from '../../../../../components/student/MockScoreReport';

export const metadata: Metadata = {title: 'Mock results'};

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Server-graded "Where the marks went" scorecard for a submitted mock. */
export default async function MockResultPage({params}: {params: Promise<{session: string}>}) {
  await requireStudent();
  const {session} = await params;
  if (!UUID.test(session)) notFound();
  // Returns null for an unsubmitted mock, nonexistent ID, or another student's session.
  const result = await mockResult(session).catch(() => null);
  if (result === null) notFound();

  return (
    <main id="main-content" tabIndex={-1} className="student-main mp-mock-page">
      <MockScoreReport result={result} />
    </main>
  );
}
