import type {Metadata} from 'next';
import {recentMocks, requireStudent, studentPrefs} from '../../../lib/traps';
import {ServerMockFlow} from '../../../components/student/ServerMockFlow';

export const metadata: Metadata = {title: 'Timed mock'};

export const dynamic = 'force-dynamic';

/** Server-graded timed mock: keys and rationales stay on the server until submission. */
export default async function MockExamPage() {
  await requireStudent();
  const [prefs, recent] = await Promise.all([studentPrefs(), recentMocks(5)]);
  const defaultProfile = prefs?.exam === 'inicet' ? 'ini-cet' : 'neet-pg';
  return (
    <main className="student-main">
      <ServerMockFlow defaultProfile={defaultProfile} recent={recent ?? []} />
    </main>
  );
}
