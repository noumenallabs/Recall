import type { ContrastCard } from "../../lib/traps";
import { LinkButton } from "../ui/Button";
import { Card } from "../ui/Card";
import { DetailShell } from "../ui/DetailShell";
import { ReviewProvenance } from "./ReviewProvenance";

export function ContrastCardView({
  card,
  preview = false,
}: {
  card: ContrastCard;
  preview?: boolean;
}) {
  return (
    <DetailShell
      width="wide"
      backHref="/bank?tab=contrast"
      backLabel="Back to Contrast cards"
      subject={card.subject}
      tags={<ReviewProvenance basis={card.reviewBasis} />}
      title={`${card.titleA} vs ${card.titleB}`}
      action={
        <LinkButton
          href={
            preview
              ? "/preview/bank-practice"
              : `/contrast/${card.cardId}?practice=1`
          }
          size="md"
          className="detail-header-cta"
        >
          Test just this difference
        </LinkButton>
      }
    >
      <section className="mp-contrast-tell" aria-label="The tell">
        <p className="mp-contrast-tell__label">The tell</p>
        <p className="mp-contrast-tell__body">{card.tell}</p>
      </section>

      <Card
        as="section"
        padding="none"
        className="detail-table-card"
        aria-label="Feature comparison"
      >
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
      </Card>

      {card.sources.length > 0 ? (
        <details className="student-review-details">
          <summary>Sources</summary>
          <ul>
            {card.sources.map((s, idx) => (
              <li key={idx}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </DetailShell>
  );
}
