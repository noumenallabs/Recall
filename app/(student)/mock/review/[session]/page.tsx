import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {errorCode, mockReview, requireStudent, runAsStudent} from '../../../../../lib/traps';
import {parseMockReviewFilter} from '../../../../../lib/mock-practice-scope';
import {FocusHeader} from '../../../../../components/student/FocusHeader';
import {MockReviewClient} from '../../../../../components/student/MockReviewClient';
import {EmptyState} from '../../../../../components/ui/EmptyState';
import {LinkButton} from '../../../../../components/ui/Button';

export const metadata: Metadata = {title: 'Mock review'};

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** All items from a submitted mock, Sure misses first, filterable across All, Wrong, Skipped, Marked, and Correct. */
export default async function MockReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{session: string}>;
  searchParams: Promise<{filter?: string}>;
}) {
  const [{session}, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(session)) {
    await requireStudent();
    notFound();
  }
  const initialFilter = parseMockReviewFilter(sp.filter);
  // Refused for an unsubmitted mock or another student's session.
  const items = await runAsStudent(() =>
    mockReview(session).catch((e) => {
      if (errorCode(e) === '42501') throw e;
      return null;
    }),
  );
  if (items === null) notFound();

  return (
    <main id="main-content" tabIndex={-1} className="student-main mp-mock-page">
      <div className="student-stack focus-session">
        <FocusHeader label="Mock review" exitHref="/mock" showTools={true} />
        <div className="mp-review-head">
          <h1 className="student-h1">Mock review</h1>
          <LinkButton href={`/mock/result/${session}`} variant="secondary" className="ui-print-hide">
            Score report
          </LinkButton>
        </div>
        {items.length === 0 ? (
          <EmptyState
            title="No questions found in this mock."
            body="Return to Timed mock to start a new paper."
            action={<LinkButton href="/mock" variant="secondary">Back to Timed mock</LinkButton>}
          />
        ) : (
          <MockReviewClient sessionId={session} items={items} initialFilter={initialFilter} />
        )}
      </div>
    </main>
  );
}
