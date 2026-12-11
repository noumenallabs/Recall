import {ChartTip} from './ChartTip';

type Answer = {title: string; correct: boolean; sure: boolean};

const KIND = {
  'right-sure': 'Right, and sure',
  'right-guess': 'Right, but guessed',
  'wrong-sure': 'Wrong while sure (a trap)',
  'wrong-guess': 'Wrong, guessed',
} as const;
type Kind = keyof typeof KIND;
const kindOf = (a: Answer): Kind => `${a.correct ? 'right' : 'wrong'}-${a.sure ? 'sure' : 'guess'}`;

/**
 * This set in answer order: a circle for right, a cross for wrong; solid when you were sure,
 * hollow when you guessed. Shape carries right/wrong, so colour is never the only cue.
 * The counts under it say the same in words.
 */
export function AnswerStrip({answers}: {answers: Answer[]}) {
  const counts: Record<Kind, number> = {'right-sure': 0, 'right-guess': 0, 'wrong-sure': 0, 'wrong-guess': 0};
  for (const a of answers) counts[kindOf(a)] += 1;
  const traps = [...new Set(answers.filter((a) => !a.correct && a.sure).map((a) => a.title))];
  return (
    <section className="strip" aria-label="Your answers in this set">
      <ChartTip>
        <ol className="strip__marks">
          {answers.map((a, i) => (
            <li key={i} className="strip__mark" data-k={kindOf(a)} data-tip={`Question ${i + 1}: ${KIND[kindOf(a)].toLowerCase()}`} data-tip-label={a.title}>
              <Glyph kind={kindOf(a)} />
              <span className="sr-only">Question {i + 1}: {KIND[kindOf(a)]}. {a.title}.</span>
            </li>
          ))}
        </ol>
      </ChartTip>
      <ul className="strip__key">
        {(Object.keys(KIND) as Kind[]).filter((k) => counts[k] > 0).map((k) => (
          <li key={k}>
            <Glyph kind={k} />
            <span><strong>{counts[k]}</strong> {KIND[k].toLowerCase()}</span>
          </li>
        ))}
      </ul>
      {traps.length > 0 ? (
        <div className="strip__traps">
          <p>Sure but wrong, worth a second look; they come back tomorrow:</p>
          <ul>
            {traps.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function Glyph({kind}: {kind: Kind}) {
  const solid = kind.endsWith('sure');
  if (kind.startsWith('right')) {
    return (
      <svg className="glyph" data-s="right" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
        <circle cx="8" cy="8" r={solid ? 6 : 5.25} fill={solid ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={solid ? 0 : 1.5} />
      </svg>
    );
  }
  return (
    <svg className="glyph" data-s="wrong" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" stroke="currentColor" strokeWidth={solid ? 3 : 1.5} strokeLinecap="round" />
    </svg>
  );
}
