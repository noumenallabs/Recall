import type {Metadata} from 'next';
import {activeMock, recentMocks, requireStudent, studentPrefs} from '../../../lib/traps';
import {ServerMockFlow} from '../../../components/student/ServerMockFlow';

export const metadata: Metadata = {title: 'Timed mock'};

export const dynamic = 'force-dynamic';

/** Server-graded timed mock: keys and rationales stay on the server until submission. */
export default async function MockExamPage() {
  await requireStudent();
  // Resolve activeMock first so any expired session auto-submits before recentMocks is read.
  const [prefs, active] = await Promise.all([studentPrefs(), activeMock()]);
  const recent = await recentMocks(12);
  const defaultProfile = prefs?.exam === 'inicet' ? 'ini-cet' : 'neet-pg';
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <ServerMockFlow defaultProfile={defaultProfile} initialSession={active} recent={recent ?? []} />
    </main>
  );
}
