import Link from 'next/link';
import type {ContrastCard} from '../../lib/traps';
import {LinkButton} from '../ui/Button';
import {Tag} from '../ui/Chip';
import {ReviewProvenance} from './ReviewProvenance';

export function ContrastCardView({
  card,
  preview = false,
}: {
  card: ContrastCard;
  preview?: boolean;
}) {
  return (
    <div className="student-stack">
      <p className="ui-small"><Link className="student-back" href="/bank?tab=contrast">Back to Contrast cards</Link></p>

      <header className="student-section">
        <div className="student-card-tags">
          {card.subject ? <Tag>{card.subject}</Tag> : null}
          <ReviewProvenance basis={card.reviewBasis} />
        </div>
        <h1 className="student-h1">
          {card.titleA} vs {card.titleB}
        </h1>
      </header>

      <div className="mp-contrast-tell">
        <p className="ui-caption student-muted">The tell</p>
        <p>{card.tell}</p>
      </div>

      <section className="student-section" aria-label="Feature comparison">
        <div className="msheet-table-wrap">
          <table className="mp-contrast-table">
            <thead>
              <tr>
                <th scope="col">Feature</th>
                <th scope="col">{card.titleA}</th>
                <th scope="col">{card.titleB}</th>
              </tr>
            </thead>
            <tbody>
              {card.rows.map((row, idx) => (
                <tr key={idx}>
                  <th scope="row">{row.feature}</th>
                  <td>{row.a}</td>
                  <td>{row.b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {card.sources.length > 0 ? (
        <details className="student-review-details">
          <summary>Sources</summary>
          <ul>
            {card.sources.map((s, idx) => (
              <li key={idx}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <LinkButton
        href={preview ? '/preview/bank-practice' : `/contrast/${card.cardId}?practice=1`}
        size="lg"
        className="student-cta"
      >
        Test just this difference
      </LinkButton>
    </div>
  );
}
