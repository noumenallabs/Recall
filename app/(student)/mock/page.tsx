import type {Metadata} from 'next';
import {requireStudent} from '../../../lib/traps';
import {EmptyState, LinkButton} from '../../../components/ui';

export const metadata: Metadata = {title: 'Timed mock'};

export const dynamic = 'force-dynamic';

/**
 * The timed mock is switched off until the server grades it: the client cannot score a paper without the
 * keys, and keys must not reach the browser before submission. Subject practice stays available.
 */
export default async function MockExamPage() {
  await requireStudent();
  return (
    <main className="student-main">
      <div className="student-stack">
        <h1 className="student-h1">Timed mock</h1>
        <EmptyState
          title="Timed mocks aren’t available yet."
          body="We’ll open them once every paper is marked on our side, exactly. Until then, practise a subject: each answer is checked and saved."
          action={<LinkButton href="/hunt" variant="secondary">Practise a subject</LinkButton>}
        />
      </div>
    </main>
  );
}
