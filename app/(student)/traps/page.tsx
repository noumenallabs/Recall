import {requireStudent} from '../../../lib/traps';
import {redirect} from 'next/navigation';
import {TrapsView, parseTab} from '../../../components/student/TrapsView';
import {overview} from '../../../lib/traps';

export const dynamic = 'force-dynamic';

export default async function TrapsPage({searchParams}: {searchParams: Promise<{tab?: string | string[]}>}) {
  await requireStudent();
  const query = await searchParams;
  const data = await overview();
  if (!data) redirect('/');
  const tab = parseTab(typeof query.tab === 'string' ? query.tab : undefined);
  return (
    <main className="student-main">
      <TrapsView overview={data} tab={tab} />
    </main>
  );
}
