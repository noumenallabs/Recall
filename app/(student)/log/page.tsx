import {requireStudent} from '../../../lib/traps';
import {LogFlow} from '../../../components/student/LogFlow';
import {SUBJECTS} from '../../../lib/traps';

export const dynamic = 'force-dynamic';

export default async function LogPage() {
  await requireStudent();
  return (
    <main className="student-main">
      <h1 className="student-h1">Log a GT</h1>
      <LogFlow subjects={SUBJECTS} />
    </main>
  );
}
