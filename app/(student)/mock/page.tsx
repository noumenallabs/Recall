import type {Metadata} from 'next';
import {activeMock, overview, recentMocks, requireStudent} from '../../../lib/traps';
import {ServerMockFlow} from '../../../components/student/ServerMockFlow';

export const metadata: Metadata = {title: 'Timed mock'};

export const dynamic = 'force-dynamic';

/** Server-graded timed mock: keys and rationales stay on the server until submission. */
export default async function MockExamPage() {
  await requireStudent();
  const [ov, recent, active] = await Promise.all([overview(), recentMocks(5), activeMock()]);
  const defaultProfile = ov?.prefs?.exam === 'inicet' ? 'ini-cet' : 'neet-pg';
  return (
    <main className="student-main">
      <ServerMockFlow
        defaultProfile={defaultProfile}
        recent={recent ?? []}
        initialSession={active ?? null}
      />
    </main>
  );
}
