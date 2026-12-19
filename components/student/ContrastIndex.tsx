'use client';

import {useMemo, useState} from 'react';
import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import type {ContrastCard} from '../../lib/traps';
import {EmptyState, LinkButton, Tag} from '../ui';
import {ReviewProvenance} from './ReviewProvenance';

const ALL_SUBJECTS = '__all__';

export function ContrastIndex({cards}: {cards: ReadonlyArray<ContrastCard>}) {
  const [selectedSubject, setSelectedSubject] = useState<string>(ALL_SUBJECTS);

  const subjects = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of cards) {
      const s = c.subject?.trim() || 'General';
      counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'en', {sensitivity: 'base'}));
  }, [cards]);

  const filtered = useMemo(() => {
    if (selectedSubject === ALL_SUBJECTS) return cards;
    return cards.filter((c) => (c.subject?.trim() || 'General') === selectedSubject);
  }, [cards, selectedSubject]);

  if (cards.length === 0) {
    return (
      <EmptyState
        title="No look-alike comparisons released yet."
        body="Clinician-reviewed look-alike pairs appear here once released."
        action={<LinkButton href="/bank" variant="secondary">Back to Questions</LinkButton>}
      />
    );
  }

  return (
    <div className="student-stack">
      {subjects.length > 1 ? (
        <div className="platform-chips" role="group" aria-label="Filter look-alike pairs by subject">
          <button
            type="button"
            className="platform-chip"
            aria-pressed={selectedSubject === ALL_SUBJECTS}
            onClick={() => setSelectedSubject(ALL_SUBJECTS)}
          >
            All ({cards.length})
          </button>
          {subjects.map(([subject, count]) => (
            <button
              key={subject}
              type="button"
              className="platform-chip"
              aria-pressed={selectedSubject === subject}
              onClick={() => setSelectedSubject(subject)}
            >
              {subject} ({count})
            </button>
          ))}
        </div>
      ) : null}

      <ul className="mp-contrast-list" aria-label="Released look-alike comparisons">
        {filtered.map((card) => (
          <li key={card.cardId} className="ui-card mp-contrast-card">
            <div className="student-card-tags">
              {card.subject ? <Tag>{card.subject}</Tag> : null}
              <ReviewProvenance basis={card.reviewBasis} />
            </div>
            <h2 className="mp-contrast-card__title">
              <Link href={`/contrast/${card.cardId}`} className="mp-contrast-card__heading-link">
                {card.titleA} vs {card.titleB}
              </Link>
            </h2>
            <p className="ui-small student-muted">{card.tell}</p>
            <div className="student-actions-row mp-contrast-card__actions">
              <Link
                href={`/contrast/${card.cardId}`}
                className="mp-contrast-card__link"
                aria-label={`Compare side by side: ${card.titleA} vs ${card.titleB}`}
              >
                <span>Compare side by side</span>
                <ChevronRight size={16} className="ms2-chev" aria-hidden="true" />
              </Link>
              <LinkButton
                href={`/contrast/${card.cardId}?practice=1`}
                variant="secondary"
                size="md"
              >
                5-question drill
              </LinkButton>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
