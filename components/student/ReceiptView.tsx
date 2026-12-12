import {LinkButton} from '../ui';
import type {Receipt} from '../../lib/traps';
import {formatDay, percent, plural} from './format';
import {RateDeltaArrow, ReceiptPerforation} from '../svg/ExamPrimitives';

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
  const better = r.rate !== null && r.previousRate !== null ? r.rate < r.previousRate : null;
  const deltaDir =
    r.rate === null || r.previousRate === null
      ? null
      : r.rate < r.previousRate
        ? 'better'
        : r.rate > r.previousRate
          ? 'worse'
          : 'flat';
  const notes: {mark: string; tone?: 'blue'; text: string}[] = [];
  if (r.tomorrow > 0) notes.push({mark: String(r.tomorrow), tone: 'blue', text: `Tomorrow: ${plural(r.tomorrow, 'card', 'cards')} to study.`});
  if (r.tomorrow === 0 && r.traps > 0) notes.push({mark: '…', text: 'Their cards are still being reviewed. You can practise their subjects meanwhile.'});
  if (r.disputed > 0) notes.push({mark: String(r.disputed), text: `${r.disputed} marked ‘key looks wrong’. Kept out of your study queue.`});
  if (r.notListed > 0) notes.push({mark: String(r.notListed), text: `${r.notListed} not in the concept list, saved by subject.`});
  return (
    <div className="receipt">
      <p className="home-date">{r.platform} · {formatDay(r.takenOn)}</p>
      <h1 className="home-h1 receipt-h1">
        {r.traps === 0 ? <>No traps in {r.name}.</> : <>{plural(r.traps, 'trap', 'traps')} found in {r.name}.</>}
      </h1>
      {sentence ? <p className="home-lede">{sentence}</p> : null}

      {r.rate !== null ? (
        <section aria-label="Rate" className="home-paper home-ruled receipt-rate">
          <p className="receipt-rate__num">{percent(r.rate)}</p>
          <p className="receipt-rate__text">
            wrong when you didn’t flag an answer
            {r.previousRate !== null && deltaDir ? (
              <span
                className="home-hand receipt-rate__was"
                data-tone={better ? 'blue' : undefined}
                style={{display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 4}}
              >
                <RateDeltaArrow direction={deltaDir} size={14} />
                <span>was {percent(r.previousRate)} at your last GT{better ? ', better' : ''}</span>
              </span>
            ) : null}
          </p>
        </section>
      ) : null}

      <ReceiptPerforation />

      {r.bySubject.length > 0 ? (
        <section className="receipt-subjects" aria-label="By subject">
          {r.bySubject.map((s) => (
            <span key={s.subject} className="receipt-chip">{s.subject} <b>{s.count}</b></span>
          ))}
        </section>
      ) : null}

      {notes.length > 0 ? (
        <ul className="notes receipt-notes">
          {notes.map((n, i) => (
            <li key={i} className="note">
              <span className="note__mark" data-tone={n.tone}>{n.mark}</span>
              <span className="note__text">{n.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="home-actions">
        <LinkButton href="/" size="lg">Back to home</LinkButton>
        <LinkButton href="/log" size="lg" variant="secondary">Log another GT</LinkButton>
      </div>
    </div>
  );
}
