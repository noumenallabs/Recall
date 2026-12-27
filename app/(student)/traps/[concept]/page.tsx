import type {Metadata} from 'next';
import Link from 'next/link';
import {conceptClearance, requireStudent} from '../../../../lib/traps';
import {EmptyState} from '../../../../components/ui/EmptyState';
import {LinkButton} from '../../../../components/ui/Button';
import {ConceptClearanceView} from '../../../../components/student/ConceptClearanceView';

export const metadata: Metadata = {title: 'Mistake clearance'};
export const dynamic = 'force-dynamic';

export default async function ConceptClearancePage({
  params,
}: {
  params: Promise<{concept: string}>;
}) {
  await requireStudent();
  const {concept} = await params;
  const conceptId = decodeURIComponent(concept);
  const data = await conceptClearance(conceptId);

  if (!data) {
    return (
      <main id="main-content" tabIndex={-1} className="student-main">
        <div className="student-stack">
          <p className="ui-small"><Link className="student-back" href="/traps">Back to My tests</Link></p>
          <EmptyState
            title="Concept not found."
            body="This concept is not in your review history yet."
            action={<LinkButton href="/traps" variant="secondary">Back to My tests</LinkButton>}
          />
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <ConceptClearanceView data={data} />
    </main>
  );
}
