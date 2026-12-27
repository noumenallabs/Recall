import type {Metadata} from 'next';
import Link from 'next/link';
import {ChevronLeft} from 'lucide-react';
import {conceptClearance, requireStudent} from '../../../../lib/traps';
import {Card} from '../../../../components/ui/Card';
import {DetailShell} from '../../../../components/ui/DetailShell';
import {EmptyState} from '../../../../components/ui/EmptyState';
import {LinkButton} from '../../../../components/ui/Button';
import {Tag} from '../../../../components/ui/Chip';
import {formatDay} from '../../../../components/student/format';

export const metadata: Metadata = {title: 'Mistake clearance'};
export const dynamic = 'force-dynamic';

const REASON_LABEL: Record<string, string> = {
  didnt_know: 'Didn’t know',
  mixed_up: 'Mixed it up',
  misread: 'Misread',
  trap: 'Fell for a trap',
};

const MODE_LABEL: Record<string, string> = {
  daily: 'Today’s paper',
  practice: 'Practice',
  retest: 'Retest',
  hunt: 'Hunt (doesn’t count to clear)',
  diagnostic: 'Baseline',
  recheck: 'Recheck',
};

const CONFIDENCE_LABEL: Record<string, string> = {
  sure: 'Sure',
  unsure: 'Unsure',
  guess: 'Guess',
};

function formatConfidence(value: string): string {
  return CONFIDENCE_LABEL[value] ?? value.charAt(0).toUpperCase() + value.slice(1);
}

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
        <div className="detail-shell detail-shell--narrow">
          <nav aria-label="Back navigation" className="detail-nav">
            <Link className="detail-back" href="/traps">
              <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" focusable="false" />
              <span>Back to My tests</span>
            </Link>
          </nav>
          <EmptyState
            headingLevel={1}
            title="Concept not found."
            body="This concept is not in your review history yet."
            action={<LinkButton href="/traps" variant="secondary">Back to My tests</LinkButton>}
          />
        </div>
      </main>
    );
  }

  const cleared = Boolean(data.clearedAt);
  // Two qualifying answers clear the concept, so an uncleared one has at most one. Several Sure
  // answers on the same question, or less than 7 days apart, still count as one.
  const doneCount = cleared ? 2 : Math.min(1, data.sureCorrect.length);

  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <DetailShell
        width="narrow"
        backHref="/traps"
        backLabel="Back to My tests"
        subject={data.subject}
        title={data.title}
        tags={
          <Tag className={cleared ? 'student-tag--ready' : undefined}>
            {cleared ? (
              <>
                Cleared <time className="ui-num" dateTime={data.clearedAt!.slice(0, 10)}>{formatDay(data.clearedAt!.slice(0, 10))}</time>
              </>
            ) : (
              <>
                <span className="ui-num">{doneCount}</span> of <span className="ui-num">2</span> to clear
              </>
            )}
          </Tag>
        }
      >
        <Card as="section" className="detail-section" aria-label="Clearance rule">
          <h2 className="detail-section-heading">How this clears</h2>
          <p>
            <strong className="ui-num">{doneCount} of 2</strong> Sure-and-right answers, on different questions, 7 days apart.
          </p>
          {!cleared && data.nextEligibleOn ? (
            <p className="ui-small student-muted">
              Next clearing answer counts from{' '}
              <time className="ui-num" dateTime={data.nextEligibleOn}>{formatDay(data.nextEligibleOn)}</time>.
            </p>
          ) : null}
          {!cleared && data.answeredToday ? (
            <p className="ui-small student-muted">
              You already answered this concept today. Practising again now is fine, but the second clearing answer must be at least 7 days after the first.
            </p>
          ) : null}
          {!cleared ? (
            <div className="detail-actions">
              <LinkButton href={`/bank/practice?concept=${encodeURIComponent(data.conceptId)}&filter=all`} size="md">
                Retry now
              </LinkButton>
            </div>
          ) : null}
        </Card>

        {Object.keys(data.missReasons).length > 0 ? (
          <Card as="section" className="detail-section" aria-label="Why you missed it">
            <h2 className="detail-section-heading">Why you missed it</h2>
            <div className="student-chips">
              {Object.entries(data.missReasons).map(([key, count]) => (
                <Tag key={key}>
                  {REASON_LABEL[key] ?? key}: <span className="ui-num">{count}</span>
                </Tag>
              ))}
            </div>
          </Card>
        ) : null}

        <Card as="section" className="detail-section" aria-label="Attempt history">
          <h2 className="detail-section-heading">Recent attempts</h2>
          {data.attempts.length === 0 ? (
            <p className="ui-small student-muted">No attempts recorded yet.</p>
          ) : (
            <ul className="student-list">
              {data.attempts.map((a, idx) => (
                <li key={`${a.itemId}-${idx}`} className="student-row">
                  <div className="student-row__main">
                    <span className="student-row__title">
                      {a.correct ? 'Right' : 'Wrong'}
                      {a.confidence ? ` · ${formatConfidence(a.confidence)}` : ''}
                    </span>
                    <span className="ui-small student-muted">
                      <time className="ui-num" dateTime={a.answeredAt.slice(0, 10)}>{formatDay(a.answeredAt.slice(0, 10))}</time> ·{' '}
                      {MODE_LABEL[a.mode] ?? a.mode}
                      {a.missReason ? ` · ${REASON_LABEL[a.missReason] ?? a.missReason}` : ''}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </DetailShell>
    </main>
  );
}
