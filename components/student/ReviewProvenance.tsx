import type { ReactNode } from "react";
import { ShieldCheck, Info } from "lucide-react";

/** Says how a card or question was checked. Renders nothing when no review basis is recorded. */
const LABEL = {
  ai: {
    short: "AI-reviewed · inspect",
    detail:
      "Checked by an AI review of the question, its key and every explanation. Not signed off by a clinician.",
  },
  clinician: {
    short: "Clinician-reviewed",
    detail:
      "Checked and signed off by clinicians against standard medical references.",
  },
} as const;

export function ReviewProvenance({
  basis,
}: {
  basis: "ai" | "clinician" | null;
}): ReactNode {
  if (!basis) return null;
  const label = LABEL[basis];
  return (
    <details className="trust-strip" data-basis={basis}>
      <summary className="trust-strip__summary">
        {basis === "clinician" ? (
          <ShieldCheck size={14} aria-hidden="true" focusable="false" />
        ) : (
          <Info size={14} aria-hidden="true" focusable="false" />
        )}
        <span>{label.short}</span>
      </summary>
      <p className="trust-strip__detail">{label.detail}</p>
    </details>
  );
}
