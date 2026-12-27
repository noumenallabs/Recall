import type { ReactNode } from "react";
import { LinkButton } from "../ui/Button";
import { Card } from "../ui/Card";
import { Tag } from "../ui/Chip";
import { DetailShell } from "../ui/DetailShell";
import { SubjectMark } from "../ui/SubjectMark";
import type { Receipt } from "../../lib/traps";
import { DeleteGtControl } from "./DeleteGtControl";
import { formatDay, percent, plural } from "./format";
import { RateDeltaArrow, ReceiptPerforation } from "../svg/ExamPrimitives";

function summarySentence(r: Receipt): ReactNode {
  const top = [...r.bySubject].sort((a, b) => b.count - a.count)[0];
  if (!top) return null;
  const repeat = r.repeats[0];
  return (
    <>
      <span className="ui-num">{top.count}</span>{" "}
      {top.count === 1 ? "is" : "are"} in {top.subject}
      {repeat ? (
        <>
          , and {repeat.title} keeps coming back (logged{" "}
          <span className="ui-num">{repeat.timesLogged}</span> times).
        </>
      ) : (
        "."
      )}
    </>
  );
}

export function ReceiptView({
  receipt: r,
  preview = false,
}: {
  receipt: Receipt;
  preview?: boolean;
}) {
  const sentence = summarySentence(r);
  const better =
    r.rate !== null && r.previousRate !== null ? r.rate < r.previousRate : null;
  // Counts are for this test's concepts only, as they stand now.
  const deltaDir =
    r.rate === null || r.previousRate === null
      ? null
      : r.rate < r.previousRate
        ? "better"
        : r.rate > r.previousRate
          ? "worse"
          : "flat";
  const notes: { mark: string; tone?: "blue"; text: ReactNode }[] = [];
  if (r.readyNow > 0) {
    notes.push({
      mark: String(r.readyNow),
      tone: "blue",
      text: `Ready to study now: ${plural(r.readyNow, "concept", "concepts")} with a reviewed card and question.`,
    });
  }
  if (r.later > 0) {
    notes.push({
      mark: String(r.later),
      text: `Answered right with Sure in the last week. ${r.later === 1 ? "It comes" : "They come"} back after that, on a different question.`,
    });
  }
  if (r.waiting > 0) {
    notes.push({
      mark: String(r.waiting),
      text: `Waiting for material: no reviewed card and question released yet. You can practise ${r.waiting === 1 ? "its subject" : "their subjects"} meanwhile.`,
    });
  }
  if (r.cleared > 0)
    notes.push({ mark: String(r.cleared), text: "Already cleared." });
  if (r.disputed > 0) {
    notes.push({
      mark: String(r.disputed),
      text: (
        <>
          <span className="ui-num">{r.disputed}</span> marked ‘key looks wrong’.
          Kept out of your study queue.
        </>
      ),
    });
  }
  if (r.notListed > 0) {
    notes.push({
      mark: String(r.notListed),
      text: (
        <>
          <span className="ui-num">{r.notListed}</span> not in the concept list,
          saved by subject.
        </>
      ),
    });
  }
  const topics = r.bySubject.length;

  return (
    <DetailShell
      width="narrow"
      backHref="/traps"
      backLabel="Back to My tests"
      className="receipt"
      kicker={
        <>
          {r.platform} ·{" "}
          <time className="ui-num" dateTime={r.takenOn}>
            {formatDay(r.takenOn)}
          </time>
        </>
      }
      title={
        r.traps === 0 ? (
          <>No mistakes logged from {r.name}.</>
        ) : (
          <>
            <span className="ui-num">{r.traps}</span>{" "}
            {r.traps === 1 ? "mistake" : "mistakes"} logged from {r.name}.
          </>
        )
      }
      tags={
        r.traps > 0 ? (
          <>
            <Tag>
              <span className="ui-num">{topics}</span>{" "}
              {topics === 1 ? "subject" : "subjects"}
            </Tag>
            {r.readyNow > 0 ? (
              <Tag className="student-tag--ready">
                <span className="ui-num">{r.readyNow}</span> ready now
              </Tag>
            ) : null}
            {r.disputed > 0 ? (
              <Tag>
                <span className="ui-num">{r.disputed}</span> key disputed
              </Tag>
            ) : null}
          </>
        ) : undefined
      }
      subtitle={sentence}
    >
      {r.rate !== null ? (
        <Card as="section" aria-label="Rate" className="receipt-rate">
          <p className="receipt-rate__num ui-num">{percent(r.rate)}</p>
          <div className="receipt-rate__text">
            <p>wrong when you didn’t flag an answer</p>
            {r.previousRate !== null && deltaDir ? (
              <p
                className="home-hand receipt-rate__was"
                data-tone={better ? "blue" : undefined}
              >
                <RateDeltaArrow direction={deltaDir} size={14} />
                <span>
                  was <span className="ui-num">{percent(r.previousRate)}</span>{" "}
                  at your last GT{better ? ", better" : ""}
                </span>
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}

      <ReceiptPerforation />

      {r.bySubject.length > 0 ? (
        <Card as="section" className="detail-section" aria-label="By subject">
          <h2 className="detail-section-heading">By subject</h2>
          <div className="receipt-subjects">
            {r.bySubject.map((s) => (
              <Tag key={s.subject} className="receipt-chip">
                <SubjectMark subject={s.subject} size={20} />
                <span>{s.subject}</span>
                <b className="ui-num">{s.count}</b>
              </Tag>
            ))}
          </div>
        </Card>
      ) : null}

      {notes.length > 0 ? (
        <Card
          as="section"
          className="detail-section"
          aria-label="Status breakdown"
        >
          <ul className="notes receipt-notes">
            {notes.map((n, i) => (
              <li key={i} className="note">
                <span className="note__mark ui-num" data-tone={n.tone}>
                  {n.mark}
                </span>
                <span className="note__text">{n.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="detail-actions home-actions">
        {r.readyNow > 0 ? (
          <>
            <LinkButton href="/study" size="md">
              Review <span className="ui-num">{r.readyNow}</span> now
            </LinkButton>
            <LinkButton href="/" size="md" variant="secondary">
              Back to home
            </LinkButton>
          </>
        ) : (
          <>
            <LinkButton href="/" size="md">
              Back to home
            </LinkButton>
            <LinkButton href="/log" size="md" variant="secondary">
              Log another GT
            </LinkButton>
            {r.traps === 0 ? (
              <DeleteGtControl
                gtId={r.gtId}
                gtName={r.name}
                traps={r.traps}
                redirectTo="/traps"
                preview={preview}
              />
            ) : null}
          </>
        )}
      </div>
    </DetailShell>
  );
}
