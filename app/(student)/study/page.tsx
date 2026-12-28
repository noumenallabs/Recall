import type {Metadata} from 'next';
import {nextCard, runAsStudent} from '../../../lib/traps';
import {StudyFlow} from '../../../components/student/StudyFlow';

export const metadata: Metadata = {title: 'Study'};

export const dynamic = 'force-dynamic';

export default async function StudyPage() {
  const card = (await runAsStudent(() => nextCard()))?.value ?? null;
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <StudyFlow initial={card} />
    </main>
  );
}
