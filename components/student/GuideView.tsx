"use client";

import { Component, type ReactNode } from "react";
import { LinkButton } from "../ui/Button";
import {
  CertaintyPlate,
  ConceptMatrixPlate,
  GtReceiptPlate,
  MockPalettePlate,
  OnboardingPaperPlate,
  ReviewGapsPlate,
  TrapLifecyclePlate,
} from "../svg/OnboardingArt";
import type { ExamKey } from "../../lib/onboarding";

class PlateBoundary extends Component<
  { fallback: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <p className="ui-small student-muted">{this.props.fallback}</p>;
    }
    return this.props.children;
  }
}

export function GuideView({
  exam = "neetpg",
  targetSitting = null,
  from = null,
}: {
  exam?: ExamKey;
  targetSitting?: string | null;
  from?: string | null;
}) {
  const plates: readonly {
    id: string;
    caption: string;
    render: () => ReactNode;
  }[] = [
    {
      id: "paper",
      caption: "Your exam sets the marking.",
      render: () => (
        <OnboardingPaperPlate exam={exam} targetSitting={targetSitting} />
      ),
    },
    {
      id: "certainty",
      caption: "Say how sure you are. Sure but wrong is a trap.",
      render: () => <CertaintyPlate />,
    },
    {
      id: "gaps",
      caption:
        "Missed questions come back tomorrow. Ones you knew come back further apart.",
      render: () => <ReviewGapsPlate />,
    },
    {
      id: "traps",
      caption: "A trap clears after two sure answers, a week apart.",
      render: () => <TrapLifecyclePlate />,
    },
    {
      id: "gt",
      caption: "Log a grand test, and its misses become traps.",
      render: () => <GtReceiptPlate />,
    },
    {
      id: "mock",
      caption: "A mock locks each section when you submit it.",
      render: () => <MockPalettePlate />,
    },
    {
      id: "bank",
      caption: "Subjects sort weakest first.",
      render: () => <ConceptMatrixPlate />,
    },
  ];

  const returnHref = from === "onboarding" ? "/onboarding" : "/";
  const returnLabel = from === "onboarding" ? "Back to setup" : "Back to Home";

  return (
    <div className="guide">
      <header className="guide__header">
        <h1 className="guide__heading">How Recall works</h1>
      </header>

      <figure className="guide-tour">
        {/* The explainer plays live from its own page: it runs Recall's screens with sample data. */}
        <iframe
          className="guide-tour__frame"
          src="/help-tour/index.html"
          title="Recall in three minutes"
          loading="lazy"
          allow="fullscreen"
        />
        <figcaption className="guide-card__caption">
          Recall in three minutes.
        </figcaption>
      </figure>

      <div className="guide__grid">
        {plates.map((plate) => (
          <figure key={plate.id} className="guide-card">
            <div className="guide-card__stage">
              <PlateBoundary fallback={plate.caption}>
                {plate.render()}
              </PlateBoundary>
            </div>
            <figcaption className="guide-card__caption">
              {plate.caption}
            </figcaption>
          </figure>
        ))}
      </div>

      <div className="guide__footer">
        <div className="guide__footer-actions">
          <LinkButton href={returnHref} variant="secondary" size="lg">
            {returnLabel}
          </LinkButton>
          <LinkButton href="/support?from=/guide" variant="ghost" size="lg">
            Need more help?
          </LinkButton>
        </div>
      </div>
    </div>
  );
}
