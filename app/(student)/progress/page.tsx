import {redirect} from 'next/navigation';
import {progress, requireStudent} from '../../../lib/traps';
import {ProgressView} from '../../../components/student/ProgressView';

export const dynamic = 'force-dynamic';

export default async function ProgressPage() {
  await requireStudent();
  const data = await progress();
  if (!data) redirect('/');
  return (
    <main className="student-main">
      <ProgressView progress={data} />
    </main>
  );
}
