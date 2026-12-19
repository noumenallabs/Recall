import type {Metadata} from 'next';
import Link from 'next/link';
import {listReleasedContrasts, requireStudent} from '../../../lib/traps';
import {ContrastIndex} from '../../../components/student/ContrastIndex';

export const metadata: Metadata = {title: 'Look-alike comparisons'};

export const dynamic = 'force-dynamic';

/** Browsable index of clinician-reviewed look-alike contrast cards, filterable by subject. */
export default async function ContrastIndexPage() {
  await requireStudent();
  const cards = (await listReleasedContrasts()) ?? [];

  return (
    <main className="student-main">
      <div className="student-stack">
        <p className="ui-small">
          <Link href="/progress" className="student-link">Back to Mark sheet</Link>
        </p>

        <header className="student-section">
          <h1 className="student-h1">Look-alike comparisons</h1>
          <p className="ui-small student-muted">
            {cards.length > 0
              ? `${cards.length} clinician-reviewed ${cards.length === 1 ? 'pair' : 'pairs'} students commonly mix up. Study the tell or run a 5-question contrast drill.`
              : 'Clinician-reviewed look-alike pairs to study side by side.'}
          </p>
        </header>

        <ContrastIndex cards={cards} />
      </div>
    </main>
  );
}
