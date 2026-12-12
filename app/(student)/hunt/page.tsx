import type {Metadata} from 'next';
import {requireStudent} from '../../../lib/traps';
import {HuntFlow} from '../../../components/student/HuntFlow';
import {SUBJECTS, weakestSubject} from '../../../lib/traps';
import type {Subject} from '../../../lib/traps';

export const metadata: Metadata = {title: 'Hunt'};

export const dynamic = 'force-dynamic';

function asSubject(value: unknown): Subject | null {
  return typeof value === 'string' && (SUBJECTS as readonly string[]).includes(value) ? (value as Subject) : null;
}

export default async function HuntPage({searchParams}: {searchParams: Promise<{subject?: string | string[]}>}) {
  await requireStudent();
  const query = await searchParams;
  const requested = asSubject(query.subject);
  const defaultSubject = requested ?? asSubject(await weakestSubject()) ?? SUBJECTS[0];
  return (
    <main className="student-main">
      <HuntFlow subjects={SUBJECTS} defaultSubject={defaultSubject} />
    </main>
  );
}
