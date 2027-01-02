'use client';

import {useMemo} from 'react';
import Link from 'next/link';
import {ArrowRight} from 'lucide-react';
import {Button, LinkButton} from '../ui/Button';
import {Skeleton} from '../ui/Skeleton';
import {
  conceptPracticeHref,
  MAX_INLINE_CONCEPTS,
  rankWeakConcepts,
  resolveSubjectPracticeAction,
  subjectConceptMapHref,
  subjectConfidentMissesHref,
} from '../../lib/bank-links';
import {useSubjectDrilldown} from './SubjectDrilldown';

export function SubjectDrilldownDrawer({
  subject,
  panelId,
  sureWrongCountOverride,
}: {
  subject: string;
  panelId: string;
  sureWrongCountOverride?: number;
}) {
  const {cache, loadSubject, sureWrongBySubject} = useSubjectDrilldown();
  const entry = cache[subject];
  const sureWrongCount = sureWrongCountOverride ?? sureWrongBySubject[subject] ?? 0;

  const ranked = useMemo(() => {
    if (entry?.status !== 'ready') return [];
    return rankWeakConcepts(entry.concepts);
  }, [entry]);

  const visibleConcepts = ranked.slice(0, MAX_INLINE_CONCEPTS);
  const isLoading = !entry || entry.status === 'loading';
  const primaryAction = entry?.status === 'ready'
    ? resolveSubjectPracticeAction(subject, entry.concepts, 'progress')
    : null;

  return (
    <div id={panelId} role="region" aria-label={`${subject} concepts`} className="ms2-drill-drawer">
      <div className="ms2-drill-actions">
        {isLoading ? (
          <Skeleton width={148} height={44} />
        ) : primaryAction ? (
          <LinkButton href={primaryAction.href} variant="primary" className="ms2-drill-action-btn ui-num">
            {primaryAction.label}
          </LinkButton>
        ) : null}
        {sureWrongCount > 0 ? (
          <LinkButton href={subjectConfidentMissesHref(subject)} variant="secondary" className="ms2-drill-action-btn ui-num">
            Redo sure-wrong ({sureWrongCount})
          </LinkButton>
        ) : null}
        <Link href={subjectConceptMapHref(subject)} className="ms2-drill-map-link">
          <span>Full concept map</span>
          <ArrowRight size={16} aria-hidden="true" focusable="false" />
        </Link>
      </div>

      {isLoading ? (
        <div className="ms2-drill-skeleton" role="status" aria-label={`Loading ${subject} concepts`}>
          <span className="sr-only">Loading concepts for {subject}</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="ms2-drill-skeleton__row" aria-hidden="true">
              <div className="ms2-drill-skeleton__text">
                <Skeleton width="66%" height={15} />
                <Skeleton width="38%" height={13} />
              </div>
              <Skeleton width={56} height={14} />
            </div>
          ))}
        </div>
      ) : entry.status === 'error' ? (
        <div className="ms2-drill-error" role="alert">
          <p className="ms2-drill-error__msg">{entry.error}</p>
          <Button
            variant="secondary"
            className="ms2-drill-retry"
            onClick={() => loadSubject(subject, true)}
          >
            Retry
          </Button>
        </div>
      ) : visibleConcepts.length === 0 ? (
        <p className="ms2-meta ms2-drill-empty">No concepts available for {subject} yet.</p>
      ) : (
        <>
          <ul className="ms2-drill-list" aria-label={`Weakest concepts in ${subject}`}>
            {visibleConcepts.map((c) => {
              const acc = c.answered > 0 ? Math.round((c.correct * 100) / c.answered) : null;
              const stats = c.answered > 0
                ? c.wrong > 0
                  ? `${c.correct}/${c.answered} (${acc}%) · ${c.wrong} wrong`
                  : `${c.correct}/${c.answered} (${acc}%)`
                : `0/${c.total} answered`;
              return (
                <li key={c.conceptId} className="ms2-drill-row">
                  <div className="ms2-drill-row__main">
                    <span className="ms2-drill-row__title">{c.title}</span>
                    <span className="ms2-meta ms2-drill-row__stats ui-num">{stats}</span>
                  </div>
                  <Link
                    href={conceptPracticeHref(subject, c, 'progress')}
                    className="ms2-drill-practise"
                    aria-label={`Practise ${c.title}`}
                  >
                    Practise
                  </Link>
                </li>
              );
            })}
          </ul>
          {ranked.length > MAX_INLINE_CONCEPTS ? (
            <p className="ms2-meta ms2-drill-more ui-num">
              Showing top {MAX_INLINE_CONCEPTS} of {ranked.length} concepts ·{' '}
              <Link href={subjectConceptMapHref(subject)} className="ms2-drill-more__link">
                View full concept map
              </Link>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
