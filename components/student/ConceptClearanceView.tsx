import type { ConceptClearance } from "../../lib/traps";
import { LinkButton } from "../ui/Button";
import { Card } from "../ui/Card";
import { Tag } from "../ui/Chip";
import { DetailShell } from "../ui/DetailShell";
import { formatDay } from "./format";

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

const CONFIDENCE_LABEL: Record<string, string> = {
  sure: "Sure",
  unsure: "Unsure",
  guess: "Guess",
};

function formatConfidence(value: string): string {
  return (
    CONFIDENCE_LABEL[value] ?? value.charAt(0).toUpperCase() + value.slice(1)
  );
}

export function ConceptClearanceView({
  data,
  preview = false,
}: {
  data: ConceptClearance;
  preview?: boolean;
}) {
  const cleared = Boolean(data.clearedAt);
  // Two qualifying answers clear the concept, so an uncleared one has at most one. Several Sure
  // answers on the same question, or less than 7 days apart, still count as one.
  const doneCount = cleared ? 2 : Math.min(1, data.sureCorrect.length);
  const retryHref = preview
    ? "/preview/bank-practice"
    : `/bank/practice?concept=${encodeURIComponent(data.conceptId)}&filter=all`;

  return (
    <DetailShell
      width="narrow"
      backHref="/traps"
      backLabel="Back to My tests"
      subject={data.subject}
      title={data.title}
      tags={
        <Tag className={cleared ? "student-tag--ready" : undefined}>
          {cleared ? (
            <>
              Cleared{" "}
              <time className="ui-num" dateTime={data.clearedAt!.slice(0, 10)}>
                {formatDay(data.clearedAt!.slice(0, 10))}
              </time>
            </>
          ) : (
            <>
              <span className="ui-num">{doneCount}</span> of{" "}
              <span className="ui-num">2</span> to clear
            </>
          )}
        </Tag>
      }
    >
      <Card as="section" className="detail-section" aria-label="Clearance rule">
        <h2 className="detail-section-heading">How this clears</h2>
        <p>
          <strong className="ui-num">{doneCount} of 2</strong> Sure-and-right
          answers, on different questions, 7 days apart.
        </p>
        {!cleared && data.nextEligibleOn ? (
          <p className="ui-small student-muted">
            Next clearing answer counts from{" "}
            <time className="ui-num" dateTime={data.nextEligibleOn}>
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
          <div className="detail-actions">
            <LinkButton href={retryHref} size="md">
              Retry now
            </LinkButton>
          </div>
        ) : null}
      </Card>

      {Object.keys(data.missReasons).length > 0 ? (
        <Card
          as="section"
          className="detail-section"
          aria-label="Why you missed it"
        >
          <h2 className="detail-section-heading">Why you missed it</h2>
          <div className="student-chips">
            {Object.entries(data.missReasons).map(([key, count]) => (
              <Tag key={key}>
                {REASON_LABEL[key] ?? key}:{" "}
                <span className="ui-num">{count}</span>
              </Tag>
            ))}
          </div>
        </Card>
      ) : null}

      <Card
        as="section"
        className="detail-section"
        aria-label="Attempt history"
      >
        <h2 className="detail-section-heading">Recent attempts</h2>
        {data.attempts.length === 0 ? (
          <p className="ui-small student-muted">No attempts recorded yet.</p>
        ) : (
          <ul className="student-list">
            {data.attempts.map((a, idx) => (
              <li key={`${a.itemId}-${idx}`} className="student-row">
                <div className="student-row__main">
                  <span className="student-row__title">
                    {a.correct ? "Right" : "Wrong"}
                    {a.confidence ? ` · ${formatConfidence(a.confidence)}` : ""}
                  </span>
                  <span className="ui-small student-muted">
                    <time
                      className="ui-num"
                      dateTime={a.answeredAt.slice(0, 10)}
                    >
                      {formatDay(a.answeredAt.slice(0, 10))}
                    </time>{" "}
                    · {MODE_LABEL[a.mode] ?? a.mode}
                    {a.missReason
                      ? ` · ${REASON_LABEL[a.missReason] ?? a.missReason}`
                      : ""}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </DetailShell>
  );
}
