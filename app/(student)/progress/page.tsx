import {redirect} from 'next/navigation';
import {home, progress, requireStudent} from '../../../lib/traps';
import {ProgressView} from '../../../components/student/ProgressView';

export const dynamic = 'force-dynamic';

export default async function ProgressPage() {
  await requireStudent();
  const [data, h] = await Promise.all([progress(), home()]);
  if (!data || !h) redirect('/');
  return (
    <main className="student-main">
      <ProgressView progress={data} home={h} />
    </main>
  );
}
