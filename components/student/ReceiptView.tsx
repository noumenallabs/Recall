import {Card, LinkButton} from '../ui';
import type {Receipt} from '../../lib/traps';
import {percent, plural} from './format';

function summarySentence(r: Receipt): string | null {
  const top = [...r.bySubject].sort((a, b) => b.count - a.count)[0];
  if (!top) return null;
  const lead = `${top.count} ${top.count === 1 ? 'is' : 'are'} in ${top.subject}`;
  const repeat = r.repeats[0];
  return repeat
    ? `${lead}, and ${repeat.title} keeps coming back (logged ${repeat.timesLogged} times).`
    : `${lead}.`;
}

export function ReceiptView({receipt: r}: {receipt: Receipt}) {
  const sentence = summarySentence(r);
  return (
    <div className="student-stack">
      <h1 className="student-h1">
        {r.traps === 0 ? (
          <>No traps in {r.name}.</>
        ) : (
          <>
            <strong>{plural(r.traps, 'trap', 'traps')} found</strong> in {r.name}.
          </>
        )}
      </h1>

      {sentence ? <p>{sentence}</p> : null}

      {r.rate !== null ? (
        <Card as="section" aria-label="Rate" className="student-hero">
          <p className="student-hero__rate">
            <strong className="student-hero__num redpen ui-num">{percent(r.rate)}</strong>{' '}
            <span className="student-hero__sentence">wrong when you didn’t flag an answer</span>
          </p>
          {r.previousRate !== null ? <p className="ui-small student-muted">was {percent(r.previousRate)} at your last GT</p> : null}
        </Card>
      ) : null}

      <ul className="student-notes">
        {r.tomorrow > 0 ? <li>Tomorrow: {plural(r.tomorrow, 'card', 'cards')}.</li> : null}
        {r.tomorrow === 0 && r.traps > 0 ? (
          <li>Their cards are still being reviewed. You can practise their subjects meanwhile.</li>
        ) : null}
        {r.disputed > 0 ? (
          <li>{r.disputed} marked ‘key looks wrong’. Kept out of your study queue.</li>
        ) : null}
        {r.notListed > 0 ? <li>{r.notListed} not in the concept list, saved by subject.</li> : null}
      </ul>

      <div className="student-cta-group">
        <LinkButton href="/" size="lg" className="student-cta">Back to today</LinkButton>
        <LinkButton href="/log" size="lg" variant="secondary" className="student-cta">Log another GT</LinkButton>
      </div>
    </div>
  );
}
