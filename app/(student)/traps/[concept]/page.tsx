import type { Metadata } from "next";
import Link from "next/link";
import { conceptClearance, requireStudent } from "../../../../lib/traps";
import { EmptyState } from "../../../../components/ui/EmptyState";
import { LinkButton } from "../../../../components/ui/Button";
import { Tag } from "../../../../components/ui/Chip";
import { formatDay } from "../../../../components/student/format";

export const metadata: Metadata = { title: "Mistake clearance" };
export const dynamic = "force-dynamic";

const REASON_LABEL: Record<string, string> = {
  didnt_know: "Didn’t know",
  mixed_up: "Mixed it up",
  misread: "Misread",
  trap: "Fell for a trap",
};

const MODE_LABEL: Record<string, string> = {
  daily: "Today’s paper",
  practice: "Practice",
  retest: "Retest",
  hunt: "Hunt (doesn’t count to clear)",
  diagnostic: "Baseline",
  recheck: "Recheck",
};

export default async function ConceptClearancePage({
  params,
}: {
  params: Promise<{ concept: string }>;
}) {
  await requireStudent();
  const { concept } = await params;
  const conceptId = decodeURIComponent(concept);
  const data = await conceptClearance(conceptId);

  if (!data) {
    return (
      <main id="main-content" tabIndex={-1} className="student-main">
        <div className="student-stack">
          <p className="ui-small">
            <Link className="student-back" href="/traps">
              Back to My tests
            </Link>
          </p>
          <EmptyState
            title="Concept not found."
            body="This concept is not in your review history yet."
            action={
              <LinkButton href="/traps" variant="secondary">
                Back to My tests
              </LinkButton>
            }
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
      <div className="student-stack">
        <p className="ui-small">
          <Link className="student-back" href="/traps">
            Back to My tests
          </Link>
        </p>

        <header className="student-section">
          <p className="ui-small student-muted">{data.subject}</p>
          <h1 className="student-h1">{data.title}</h1>
          <div className="student-actions-row">
            <Tag className={cleared ? "student-tag--ready" : undefined}>
              {cleared
                ? `Cleared ${formatDay(data.clearedAt!.slice(0, 10))}`
                : `${doneCount} of 2 to clear`}
            </Tag>
          </div>
        </header>

        <section
          className="ui-card student-section"
          aria-label="Clearance rule"
        >
          <h2 className="ui-heading">How this clears</h2>
          <p className="ui-num">
            <strong>{doneCount} of 2</strong> Sure-and-right answers, on
            different questions, 7 days apart.
          </p>
          {!cleared && data.nextEligibleOn ? (
            <p className="ui-small student-muted">
              Next clearing answer counts from{" "}
              <time dateTime={data.nextEligibleOn}>
                {formatDay(data.nextEligibleOn)}
              </time>
              .
            </p>
          ) : null}
          {!cleared && data.answeredToday ? (
            <p className="ui-small student-muted">
              You already answered this concept today. Practising again now is
              fine, but the second clearing answer must be at least 7 days after
              the first.
            </p>
          ) : null}
          {!cleared ? (
            <LinkButton
              href={`/bank/practice?concept=${encodeURIComponent(data.conceptId)}&filter=all`}
              size="lg"
              className="student-cta"
            >
              Retry now
            </LinkButton>
          ) : null}
        </section>

        {Object.keys(data.missReasons).length > 0 ? (
          <section className="student-section" aria-label="Why you missed it">
            <h2 className="ui-heading">Why you missed it</h2>
            <div className="student-chips">
              {Object.entries(data.missReasons).map(([key, count]) => (
                <Tag key={key}>
                  {REASON_LABEL[key] ?? key}: {count}
                </Tag>
              ))}
            </div>
          </section>
        ) : null}

        <section className="student-section" aria-label="Attempt history">
          <h2 className="ui-heading">Recent attempts</h2>
          {data.attempts.length === 0 ? (
            <p className="ui-small student-muted">No attempts recorded yet.</p>
          ) : (
            <ul className="student-list">
              {data.attempts.map((a, idx) => (
                <li key={`${a.itemId}-${idx}`} className="student-row">
                  <div className="student-row__main">
                    <span className="student-row__title">
                      {a.correct ? "Right" : "Wrong"}
                      {a.confidence ? ` · ${a.confidence}` : ""}
                    </span>
                    <span className="ui-small student-muted">
                      {formatDay(a.answeredAt.slice(0, 10))} ·{" "}
                      {MODE_LABEL[a.mode] ?? a.mode}
                      {a.missReason
                        ? ` · ${REASON_LABEL[a.missReason] ?? a.missReason}`
                        : ""}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
