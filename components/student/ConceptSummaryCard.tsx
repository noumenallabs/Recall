'use client';

import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import type {ConceptSummary} from '../../lib/traps';

export type ConceptSummaryCardProps = {
  summary?: ConceptSummary | null;
  conceptId?: string | null;
  fallbackTitle?: string | null;
  preview?: boolean;
};

export function ConceptSummaryCard({
  summary,
  conceptId,
  fallbackTitle,
  preview = false,
}: ConceptSummaryCardProps) {
  const core = summary?.core?.trim() ?? '';
  const trap = summary?.trap?.trim() ?? '';
  const title = summary?.title?.trim() || fallbackTitle?.trim() || '';
  const trimmedConceptId = conceptId?.trim() ?? '';
  const href = trimmedConceptId
    ? preview
      ? '/preview/trap-concept'
      : `/traps/${encodeURIComponent(trimmedConceptId)}`
    : null;
  const hasSummary = Boolean(core || trap);

  if (!hasSummary && !href) return null;

  if (!hasSummary && href) {
    return (
      <div className="q2-concept-link-row">
        <Link className="q2-concept-summary__link" href={href}>
          <span>Open concept card</span>
          <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <section
      className="q2-concept-summary"
      aria-label={title ? `Concept takeaway: ${title}` : 'Concept takeaway'}
    >
      <div className="q2-concept-summary__head">
        <div className="q2-concept-summary__title-wrap">
          <p className="q2-concept-summary__kicker">Concept takeaway</p>
          {title ? <p className="q2-concept-summary__title">{title}</p> : null}
        </div>
        {href ? (
          <Link className="q2-concept-summary__link" href={href}>
            <span>Open concept card</span>
            <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      {core ? <p className="q2-concept-summary__core">{core}</p> : null}
      {trap ? (
        <div className="q2-concept-summary__trap">
          <p className="q2-concept-summary__trap-label">The trap</p>
          <p className="q2-concept-summary__trap-body">{trap}</p>
        </div>
      ) : null}
    </section>
  );
}
