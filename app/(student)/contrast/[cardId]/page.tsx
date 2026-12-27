import type { Metadata } from "next";
import Link from "next/link";
import {
  contrastSet,
  listReleasedContrasts,
  requireStudent,
} from "../../../../lib/traps";
import { EmptyState } from "../../../../components/ui/EmptyState";
import { LinkButton } from "../../../../components/ui/Button";
import { Tag } from "../../../../components/ui/Chip";
import { QuizFlow } from "../../../../components/student/QuizFlow";
import { ReviewProvenance } from "../../../../components/student/ReviewProvenance";

export const metadata: Metadata = { title: "Look-alike comparison" };
export const dynamic = "force-dynamic";

export default async function ContrastCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ cardId: string }>;
  searchParams: Promise<{ practice?: string }>;
}) {
  await requireStudent();
  const { cardId } = await params;
  const { practice } = await searchParams;
  const cards = (await listReleasedContrasts()) ?? [];
  const card = cards.find((c) => c.cardId === cardId) ?? null;

  if (!card) {
    return (
      <main id="main-content" tabIndex={-1} className="student-main">
        <div className="student-stack">
          <p className="ui-small">
            <Link className="student-back" href="/bank?tab=contrast">
              Back to Contrast cards
            </Link>
          </p>
          <EmptyState
            headingLevel={1}
            title="Look-alike card not available."
            body="Only clinician-reviewed look-alike comparisons appear here."
            action={
              <LinkButton href="/bank?tab=contrast" variant="secondary">
                Back to Contrast cards
              </LinkButton>
            }
          />
        </div>
      </main>
    );
  }

  if (practice === "1") {
    const items = (await contrastSet(card.cardId, 5)) ?? [];
    if (items.length === 0) {
      return (
        <main id="main-content" tabIndex={-1} className="student-main">
          <div className="student-stack">
            <p className="ui-small">
              <Link className="student-back" href={`/contrast/${card.cardId}`}>
                Back to comparison
              </Link>
            </p>
            <EmptyState
              headingLevel={1}
              title="No practice questions available for this pair yet."
              body="Questions appear once both concepts have released items."
              action={
                <LinkButton
                  href={`/contrast/${card.cardId}`}
                  variant="secondary"
                >
                  Back to comparison
                </LinkButton>
              }
            />
          </div>
        </main>
      );
    }
    return (
      <main id="main-content" tabIndex={-1} className="student-main">
        <QuizFlow
          mode="bank"
          title={`${card.titleA} vs ${card.titleB}`}
          items={items}
          origin={{
            href: `/contrast/${card.cardId}`,
            label: "Back to comparison",
          }}
          secondaryAction={{
            href: `/contrast/${card.cardId}?practice=1`,
            label: "Test this pair again",
            reload: true,
          }}
        />
      </main>
    );
  }

  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <div className="student-stack">
        <p className="ui-small">
          <Link className="student-back" href="/bank?tab=contrast">
            Back to Contrast cards
          </Link>
        </p>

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
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <LinkButton
          href={`/contrast/${card.cardId}?practice=1`}
          size="lg"
          className="student-cta"
        >
          Test just this difference
        </LinkButton>
      </div>
    </main>
  );
}
