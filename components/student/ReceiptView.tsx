import { LinkButton } from "../ui/Button";
import type { Receipt } from "../../lib/traps";
import { DeleteGtControl } from "./DeleteGtControl";
import { formatDay, percent, plural } from "./format";
import { RateDeltaArrow, ReceiptPerforation } from "../svg/ExamPrimitives";

function summarySentence(r: Receipt): string | null {
  const top = [...r.bySubject].sort((a, b) => b.count - a.count)[0];
  if (!top) return null;
  const lead = `${top.count} ${top.count === 1 ? "is" : "are"} in ${top.subject}`;
  const repeat = r.repeats[0];
  return repeat
    ? `${lead}, and ${repeat.title} keeps coming back (logged ${repeat.timesLogged} times).`
    : `${lead}.`;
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
  const notes: { mark: string; tone?: "blue"; text: string }[] = [];
  if (r.readyNow > 0)
    notes.push({
      mark: String(r.readyNow),
      tone: "blue",
      text: `Ready to study now: ${plural(r.readyNow, "concept", "concepts")} with a reviewed card and question.`,
    });
  if (r.later > 0)
    notes.push({
      mark: String(r.later),
      text: `Answered right with Sure in the last week. ${r.later === 1 ? "It comes" : "They come"} back after that, on a different question.`,
    });
  if (r.waiting > 0)
    notes.push({
      mark: String(r.waiting),
      text: `Waiting for material: no reviewed card and question released yet. You can practise ${r.waiting === 1 ? "its subject" : "their subjects"} meanwhile.`,
    });
  if (r.cleared > 0)
    notes.push({ mark: String(r.cleared), text: `Already cleared.` });
  if (r.disputed > 0)
    notes.push({
      mark: String(r.disputed),
      text: `${r.disputed} marked ‘key looks wrong’. Kept out of your study queue.`,
    });
  if (r.notListed > 0)
    notes.push({
      mark: String(r.notListed),
      text: `${r.notListed} not in the concept list, saved by subject.`,
    });
  const topics = r.bySubject.length;
  return (
    <div className="receipt">
      <p className="home-date">
        {r.platform} · {formatDay(r.takenOn)}
      </p>
      <h1 className="home-h1 receipt-h1">
        {r.traps === 0 ? (
          <>No mistakes logged from {r.name}.</>
        ) : (
          <>
            {plural(r.traps, "mistake", "mistakes")} logged from {r.name}.
          </>
        )}
      </h1>
      {r.traps > 0 ? (
        <p className="ui-caption home-muted">
          {plural(topics, "subject", "subjects")}
          {r.readyNow > 0 ? ` · ${r.readyNow} ready now` : ""}
          {r.disputed > 0 ? ` · ${r.disputed} key disputed` : ""}
        </p>
      ) : null}
      {sentence ? <p className="home-lede">{sentence}</p> : null}

      {r.rate !== null ? (
        <section
          aria-label="Rate"
          className="home-paper home-ruled receipt-rate"
        >
          <p className="receipt-rate__num">{percent(r.rate)}</p>
          <p className="receipt-rate__text">
            wrong when you didn’t flag an answer
            {r.previousRate !== null && deltaDir ? (
              <span
                className="home-hand receipt-rate__was"
                data-tone={better ? "blue" : undefined}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  marginLeft: 4,
                }}
              >
                <RateDeltaArrow direction={deltaDir} size={14} />
                <span>
                  was {percent(r.previousRate)} at your last GT
                  {better ? ", better" : ""}
                </span>
              </span>
            ) : null}
          </p>
        </section>
      ) : null}

      <ReceiptPerforation />

      {r.bySubject.length > 0 ? (
        <section className="receipt-subjects" aria-label="By subject">
          {r.bySubject.map((s) => (
            <span key={s.subject} className="receipt-chip">
              {s.subject} <b>{s.count}</b>
            </span>
          ))}
        </section>
      ) : null}

      {notes.length > 0 ? (
        <ul className="notes receipt-notes">
          {notes.map((n, i) => (
            <li key={i} className="note">
              <span className="note__mark" data-tone={n.tone}>
                {n.mark}
              </span>
              <span className="note__text">{n.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="home-actions">
        {r.readyNow > 0 ? (
          <>
            <LinkButton href="/study" size="lg">
              Review {r.readyNow} now
            </LinkButton>
            <LinkButton href="/" size="lg" variant="secondary">
              Back to home
            </LinkButton>
          </>
        ) : (
          <>
            <LinkButton href="/" size="lg">
              Back to home
            </LinkButton>
            <LinkButton href="/log" size="lg" variant="secondary">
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
    </div>
  );
}
