import { ChartTip } from "./ChartTip";
import { VerdictCheck, VerdictCross } from "../../svg/ExamPrimitives";

type Answer = { title: string; correct: boolean; sure: boolean };

const KIND = {
  "right-sure": "Right, and sure",
  "right-guess": "Right, but guessed",
  "wrong-sure": "Wrong while sure (a trap)",
  "wrong-guess": "Wrong, guessed",
} as const;
type Kind = keyof typeof KIND;
const kindOf = (a: Answer): Kind =>
  `${a.correct ? "right" : "wrong"}-${a.sure ? "sure" : "guess"}`;

/**
 * This set in answer order: a check/circle for right, a cross for wrong; solid or ringed when you were sure,
 * lighter when you guessed. Shape carries right/wrong, so colour is never the only cue.
 */
export function AnswerStrip({ answers }: { answers: Answer[] }) {
  const counts: Record<Kind, number> = {
    "right-sure": 0,
    "right-guess": 0,
    "wrong-sure": 0,
    "wrong-guess": 0,
  };
  for (const a of answers) counts[kindOf(a)] += 1;
  const traps = [
    ...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title)),
  ];
  return (
    <section className="strip" aria-label="Your answers in this set">
      <ChartTip>
        <ol className="strip__marks">
          {answers.map((a, i) => (
            <li
              key={i}
              className="strip__mark"
              tabIndex={0}
              data-k={kindOf(a)}
              data-tip={`Question ${i + 1}: ${KIND[kindOf(a)].toLowerCase()}`}
              data-tip-label={a.title}
            >
              <Glyph kind={kindOf(a)} />
              <span className="sr-only">
                Question {i + 1}: {KIND[kindOf(a)]}. {a.title}.
              </span>
            </li>
          ))}
        </ol>
      </ChartTip>
      <ul className="strip__key">
        {(Object.keys(KIND) as Kind[])
          .filter((k) => counts[k] > 0)
          .map((k) => (
            <li key={k}>
              <Glyph kind={k} />
              <span>
                <strong>{counts[k]}</strong> {KIND[k].toLowerCase()}
              </span>
            </li>
          ))}
      </ul>
      {traps.length > 0 ? (
        <div className="strip__traps">
          <p>Sure but wrong, worth a second look; they come back tomorrow:</p>
          <ul>
            {traps.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function Glyph({ kind }: { kind: Kind }) {
  if (kind === "right-sure") {
    return <VerdictCheck size={16} className="glyph" />;
  }
  if (kind === "right-guess") {
    return (
      <svg
        className="glyph"
        data-s="right"
        viewBox="0 0 16 16"
        width="16"
        height="16"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          cx="8"
          cy="8"
          r={5.25}
          fill="none"
          stroke="var(--ok)"
          strokeWidth={1.5}
          strokeDasharray="2.5 2"
        />
      </svg>
    );
  }
  return (
    <VerdictCross size={16} ringed={kind === "wrong-sure"} className="glyph" />
  );
}
