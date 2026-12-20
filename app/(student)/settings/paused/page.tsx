import type {Metadata} from 'next';
import Link from 'next/link';
import {requireStudent, suspendedItems} from '../../../../lib/traps';
import {SuspendedItemsList} from '../../../../components/student/SuspendedItemsList';

export const metadata: Metadata = {title: 'Paused cards'};
export const dynamic = 'force-dynamic';

export default async function PausedCardsPage() {
  await requireStudent();
  const items = (await suspendedItems()) ?? [];

  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <div className="student-stack">
        <p className="ui-small"><Link href="/settings">Back to Settings</Link></p>
        <header className="student-section">
          <h1 className="student-h1">Paused cards</h1>
          <p className="ui-small student-muted">
            Suspended questions stay out of your daily practice, review queues, and study cards until you un-suspend them.
          </p>
        </header>
        <SuspendedItemsList initialItems={items} />
      </div>
    </main>
  );
}
