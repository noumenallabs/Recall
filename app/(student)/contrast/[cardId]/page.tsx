import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import {
  contrastSet,
  listReleasedContrasts,
  requireStudent,
} from "../../../../lib/traps";
import { EmptyState } from "../../../../components/ui/EmptyState";
import { LinkButton } from "../../../../components/ui/Button";
import { ContrastCardView } from "../../../../components/student/ContrastCardView";
import { QuizFlow } from "../../../../components/student/QuizFlow";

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
        <div className="detail-shell detail-shell--narrow">
          <nav aria-label="Back navigation" className="detail-nav">
            <Link className="detail-back" href="/bank?tab=contrast">
              <ChevronLeft
                size={18}
                strokeWidth={2}
                aria-hidden="true"
                focusable="false"
              />
              <span>Back to Contrast cards</span>
            </Link>
          </nav>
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
          <div className="detail-shell detail-shell--narrow">
            <nav aria-label="Back navigation" className="detail-nav">
              <Link className="detail-back" href={`/contrast/${card.cardId}`}>
                <ChevronLeft
                  size={18}
                  strokeWidth={2}
                  aria-hidden="true"
                  focusable="false"
                />
                <span>Back to comparison</span>
              </Link>
            </nav>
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
      <ContrastCardView card={card} />
    </main>
  );
}
