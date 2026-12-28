'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import Link from 'next/link';
import {Button, LinkButton} from '../ui/Button';
import {Chip} from '../ui/Chip';
import {EmptyState} from '../ui/EmptyState';
import {useAnnouncer} from '../ui/LiveRegion';
import type {ContrastCardSummary} from '../../lib/traps';
import {contrastSubjects, filterContrastCards, type BankTab} from '../../lib/bank-tabs';
import type {BankHubActions} from './BankHub';
import {useStudentActions} from './actions-context';
import {ReviewProvenance} from './ReviewProvenance';

const n = (x: number) => x.toLocaleString('en-IN');

export function BankContrastTab({
  contrasts,
  contrastCount,
  act,
  onContrastsLoaded,
  onSelectTab,
}: {
  contrasts: ContrastCardSummary[] | null;
  contrastCount: number;
  act: BankHubActions;
  onContrastsLoaded: (cards: ContrastCardSummary[]) => void;
  onSelectTab: (next: BankTab) => void;
}) {
  const {actions: ctxActions} = useStudentActions();
  const {announceAssertive, announcePolite} = useAnnouncer();

  const [contrastSubject, setContrastSubject] = useState<string | null>(null);
  const [contrastQuery, setContrastQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const contrastHasInteractedRef = useRef(false);
  const contrastAnnounceModeRef = useRef<'immediate' | 'debounced'>('debounced');

  // Lazy-load contrast summaries once when the Contrast tab is opened without SSR-hydrated cards.
  useEffect(() => {
    if (contrasts !== null) return;
    if (contrastCount === 0) {
      onContrastsLoaded([]);
      return;
    }

    const fetchSummaries =
      act.listReleasedContrastSummariesAction ?? ctxActions.listReleasedContrastSummariesAction;
    let alive = true;
    setLoading(true);
    setError(null);
    announcePolite('Loading contrast cards…');

    void fetchSummaries()
      .then((res) => {
        if (!alive) return;
        setLoading(false);
        if (!res.ok) {
          setError(res.message);
          announceAssertive(res.message);
          return;
        }
        onContrastsLoaded(res.data);
        announcePolite(
          res.data.length === 0
            ? 'No contrast cards found.'
            : `Loaded ${res.data.length} contrast ${res.data.length === 1 ? 'card' : 'cards'}.`,
        );
      })
      .catch(() => {
        if (!alive) return;
        const msg = 'Could not load contrast cards. Try again.';
        setLoading(false);
        setError(msg);
        announceAssertive(msg);
      });

    return () => {
      alive = false;
    };
  }, [contrasts, contrastCount, retryCount, act, ctxActions, onContrastsLoaded, announcePolite, announceAssertive]);

  const cards = contrasts ?? [];
  const contrastSubjectList = useMemo(() => contrastSubjects(cards), [cards]);
  const visibleContrasts = useMemo(
    () => filterContrastCards(cards, contrastSubject, contrastQuery),
    [cards, contrastSubject, contrastQuery],
  );

  useEffect(() => {
    if (!contrastHasInteractedRef.current) return;
    const count = visibleContrasts.length;
    const trimmed = contrastQuery.trim();
    let message: string;
    if (count === 0) {
      if (trimmed) {
        message = `No contrast cards match “${trimmed}”.`;
      } else if (contrastSubject) {
        message = `No contrast cards in ${contrastSubject}.`;
      } else {
        message = 'No contrast cards found.';
      }
    } else {
      message = `${count} contrast ${count === 1 ? 'card' : 'cards'} shown.`;
    }
    const debounceMs = contrastAnnounceModeRef.current === 'debounced' ? 300 : 0;
    announcePolite(message, debounceMs);
  }, [visibleContrasts.length, contrastSubject, contrastQuery, announcePolite]);

  return (
    <section
      id="bank-panel-contrast"
      role="tabpanel"
      aria-labelledby="bank-tab-contrast"
      className="rd-bank-panel"
    >
      {error ? (
        <div className="rd-saved-notes-error" role="alert">
          <p className="ui-small rd-saved-notes-error__text">{error}</p>
          <Button
            type="button"
            variant="secondary"
            size="md"
            loading={loading}
            onClick={() => {
              setError(null);
              setRetryCount((c) => c + 1);
            }}
          >
            Retry
          </Button>
        </div>
      ) : null}

      {contrasts === null && loading ? (
        <p className="rd-meta rd-bank-empty">Loading contrast cards…</p>
      ) : contrasts === null && error ? null : cards.length === 0 ? (
        <div className="student-stack" style={{marginTop: 18}}>
          <EmptyState
            title="No contrast cards yet."
            body="Clinician-reviewed look-alike comparisons appear here once released."
            action={
              <Button variant="secondary" onClick={() => onSelectTab('subjects')}>
                Browse subjects
              </Button>
            }
          />
        </div>
      ) : (
        <div className="rd-bank-wrap">
          <div className="rd-bank-search">
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="rd-bank-search__icon"
              aria-hidden="true"
            >
              <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z" />
              <path d="M20 20l-4-4" />
            </svg>
            <input
              type="search"
              className="rd-bank-search__input"
              value={contrastQuery}
              onChange={(e) => {
                contrastHasInteractedRef.current = true;
                contrastAnnounceModeRef.current = 'debounced';
                setContrastQuery(e.target.value);
              }}
              placeholder="Search look-alike pairs or key tells"
              aria-label="Search contrast cards"
              autoComplete="off"
            />
            {contrastQuery ? (
              <button
                type="button"
                className="rd-bank-search__clear"
                onClick={() => {
                  contrastHasInteractedRef.current = true;
                  contrastAnnounceModeRef.current = 'immediate';
                  setContrastQuery('');
                }}
                aria-label="Clear search"
              >
                ×
              </button>
            ) : null}
          </div>

          {contrastSubjectList.length > 1 ? (
            <div className="rd-bank-chips" role="group" aria-label="Filter contrast cards by subject">
              <Chip
                size="compact"
                showCheck={false}
                selected={contrastSubject === null}
                count={n(cards.length)}
                onClick={() => {
                  contrastHasInteractedRef.current = true;
                  contrastAnnounceModeRef.current = 'immediate';
                  setContrastSubject(null);
                }}
              >
                All
              </Chip>
              {contrastSubjectList.map((entry) => {
                const active = contrastSubject === entry.subject;
                return (
                  <Chip
                    key={entry.subject}
                    size="compact"
                    showCheck={false}
                    selected={active}
                    count={n(entry.count)}
                    onClick={() => {
                      contrastHasInteractedRef.current = true;
                      contrastAnnounceModeRef.current = 'immediate';
                      setContrastSubject(active ? null : entry.subject);
                    }}
                  >
                    {entry.subject}
                  </Chip>
                );
              })}
            </div>
          ) : null}

          {visibleContrasts.length === 0 ? (
            <div className="rd-bank-empty">
              <p className="rd-meta">
                {contrastQuery.trim()
                  ? `No contrast cards match “${contrastQuery.trim()}”.`
                  : `No contrast cards in ${contrastSubject}.`}
              </p>
              <Button
                variant="ghost"
                onClick={() => {
                  contrastHasInteractedRef.current = true;
                  contrastAnnounceModeRef.current = 'immediate';
                  setContrastSubject(null);
                  setContrastQuery('');
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <ul className="rd-contrast-list" aria-label="Look-alike contrast cards">
              {visibleContrasts.map((card) => (
                <li key={card.cardId} className="rd-contrast-card">
                  <div className="rd-contrast-card__tags">
                    {card.subject ? <span className="rd-pill">{card.subject}</span> : null}
                    <ReviewProvenance basis={card.reviewBasis} />
                  </div>
                  <h2 className="rd-contrast-card__title">
                    <Link href={`/contrast/${card.cardId}`} className="rd-contrast-card__link">
                      {card.titleA} vs {card.titleB}
                    </Link>
                  </h2>
                  <p className="rd-contrast-card__tell">{card.tell}</p>
                  <div className="rd-contrast-card__actions">
                    <LinkButton href={`/contrast/${card.cardId}?practice=1`} variant="ghost" size="md">
                      Test pair
                    </LinkButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
