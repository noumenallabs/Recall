'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {Download, Layers, Pencil, Play, Plus, Search, Trash2} from 'lucide-react';
import {Button} from '../ui/Button';
import {EmptyState} from '../ui/EmptyState';
import {useAnnouncer} from '../ui/LiveRegion';
import type {
  CreateFlashcardResult,
  FlashcardDeck,
  FlashcardDecksSummary,
  FlashcardItem,
  FlashcardRating,
} from '../../lib/traps';
import {MAX_DECK_NAME_LENGTH, parseClozeSegments, validateDeckName} from '../../lib/flashcards';
import type {BankHubActions} from './BankHub';
import {useStudentActions} from './actions-context';
import {FlashcardComposer} from './FlashcardComposer';
import {FlashcardReviewSession} from './FlashcardReviewSession';

const n = (x: number) => x.toLocaleString('en-IN');

export function BankFlashcardsTab({
  initialSummary,
  preview,
  act,
  onDueCountChange,
}: {
  initialSummary?: FlashcardDecksSummary | null;
  preview: boolean;
  act: BankHubActions;
  onDueCountChange?: (totalDue: number) => void;
}) {
  const {actions: ctxActions} = useStudentActions();
  const {announceAssertive, announcePolite} = useAnnouncer();

  const listDecks = act.listFlashcardDecksAction ?? ctxActions.listFlashcardDecksAction;
  const createDeck = act.createFlashcardDeckAction ?? ctxActions.createFlashcardDeckAction;
  const renameDeck = act.renameFlashcardDeckAction ?? ctxActions.renameFlashcardDeckAction;
  const deleteDeck = act.deleteFlashcardDeckAction ?? ctxActions.deleteFlashcardDeckAction;
  const listCards = act.listFlashcardsAction ?? ctxActions.listFlashcardsAction;
  const deleteCard = act.deleteFlashcardAction ?? ctxActions.deleteFlashcardAction;
  const reviewCard = act.reviewFlashcardAction ?? ctxActions.reviewFlashcardAction;
  const createCard = act.createFlashcardAction ?? ctxActions.createFlashcardAction;
  const updateCard = act.updateFlashcardAction ?? ctxActions.updateFlashcardAction;

  const [decks, setDecks] = useState<FlashcardDeck[]>(() => initialSummary?.decks ?? []);
  const [decksLoaded, setDecksLoaded] = useState<boolean>(Boolean(initialSummary));
  const [decksLoading, setDecksLoading] = useState<boolean>(!initialSummary);
  const [error, setError] = useState<string | null>(null);

  // Selected deck filter for browsing cards (null = all decks)
  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [cardsLoading, setCardsLoading] = useState(false);

  // Deck CRUD state
  const [newDeckOpen, setNewDeckOpen] = useState(false);
  const [newDeckName, setNewDeckName] = useState('');
  const [deckBusy, setDeckBusy] = useState(false);
  const [renamingDeckId, setRenamingDeckId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteDeckId, setConfirmDeleteDeckId] = useState<string | null>(null);

  // Card composer / edit state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<FlashcardItem | null>(null);

  // Active review session
  const [reviewSession, setReviewSession] = useState<{
    deckId: string | null;
    deckName: string;
    cards: FlashcardItem[];
  } | null>(null);
  const [reviewLoadingDeckId, setReviewLoadingDeckId] = useState<string | null>(null);

  const reqRef = useRef(0);

  const refreshDecks = useCallback(async () => {
    setDecksLoading(true);
    setError(null);
    const res = await listDecks();
    setDecksLoading(false);
    setDecksLoaded(true);
    if (!res.ok) {
      setError(res.message);
      announceAssertive(res.message);
      return;
    }
    setDecks(res.data.decks);
    onDueCountChange?.(res.data.totalDue);
  }, [listDecks, announceAssertive, onDueCountChange]);

  useEffect(() => {
    if (!decksLoaded) {
      void refreshDecks();
    }
  }, [decksLoaded, refreshDecks]);

  // Debounce search input
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed === debouncedQuery) return;
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), 220);
    return () => window.clearTimeout(timer);
  }, [query, debouncedQuery]);

  const loadCards = useCallback(
    async (deckId: string | null, search: string) => {
      const reqId = ++reqRef.current;
      setCardsLoading(true);
      const res = await listCards({
        deckId,
        query: search || null,
        dueOnly: false,
        limit: 100,
      });
      if (reqId !== reqRef.current) return;
      setCardsLoading(false);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setCards(res.data.cards);
    },
    [listCards],
  );

  useEffect(() => {
    if (reviewSession) return;
    void loadCards(activeDeckId, debouncedQuery);
  }, [activeDeckId, debouncedQuery, reviewSession, loadCards]);

  async function handleCreateDeck() {
    if (deckBusy) return;
    const checked = validateDeckName(newDeckName);
    if (!checked.ok) {
      setError(checked.message);
      announceAssertive(checked.message);
      return;
    }
    setDeckBusy(true);
    setError(null);
    try {
      const res = await createDeck(checked.name);
      if (!res.ok) {
        setError(res.message);
        announceAssertive(res.message);
        return;
      }
      setDecks((prev) => [...prev, res.data]);
      setNewDeckName('');
      setNewDeckOpen(false);
      announcePolite(`Deck “${res.data.name}” created.`);
    } finally {
      setDeckBusy(false);
    }
  }

  async function handleRenameDeck(deckId: string) {
    if (deckBusy) return;
    const checked = validateDeckName(renameValue);
    if (!checked.ok) {
      setError(checked.message);
      announceAssertive(checked.message);
      return;
    }
    setDeckBusy(true);
    setError(null);
    try {
      const res = await renameDeck(deckId, checked.name);
      if (!res.ok) {
        setError(res.message);
        announceAssertive(res.message);
        return;
      }
      setDecks((prev) => prev.map((d) => (d.id === deckId ? res.data : d)));
      setCards((prev) => prev.map((c) => (c.deckId === deckId ? {...c, deckName: res.data.name} : c)));
      setRenamingDeckId(null);
      setRenameValue('');
      announcePolite(`Deck renamed to “${res.data.name}”.`);
    } finally {
      setDeckBusy(false);
    }
  }

  async function handleDeleteDeck(deckId: string) {
    if (deckBusy) return;
    setDeckBusy(true);
    setError(null);
    try {
      const res = await deleteDeck(deckId);
      if (!res.ok) {
        setError(res.message);
        announceAssertive(res.message);
        return;
      }
      const nextDecks = decks.filter((d) => d.id !== deckId);
      setDecks(nextDecks);
      onDueCountChange?.(nextDecks.reduce((s, d) => s + d.dueCards, 0));
      if (activeDeckId === deckId) setActiveDeckId(null);
      setCards((prev) => prev.filter((c) => c.deckId !== deckId));
      setConfirmDeleteDeckId(null);
      announcePolite('Deck deleted.');
    } finally {
      setDeckBusy(false);
    }
  }

  async function handleStartReview(deck: FlashcardDeck | null, dueOnly: boolean) {
    const key = deck ? deck.id : '__all__';
    setReviewLoadingDeckId(key);
    setError(null);
    try {
      const res = await listCards({
        deckId: deck?.id ?? null,
        dueOnly,
        limit: 100,
      });
      if (!res.ok) {
        setError(res.message);
        announceAssertive(res.message);
        return;
      }
      if (res.data.cards.length === 0) {
        const msg = dueOnly ? 'No cards due right now.' : 'No cards in this deck yet.';
        setError(msg);
        announcePolite(msg);
        return;
      }
      setReviewSession({
        deckId: deck?.id ?? null,
        deckName: deck ? deck.name : 'All due cards',
        cards: res.data.cards,
      });
    } finally {
      setReviewLoadingDeckId(null);
    }
  }

  async function handleRateInSession(cardId: string, rating: FlashcardRating) {
    const res = await reviewCard(cardId, rating);
    if (res.ok) {
      setDecks((prev) => {
        const next = prev.map((d) =>
          d.id === res.data.deckId ? {...d, dueCards: Math.max(0, d.dueCards - 1)} : d,
        );
        onDueCountChange?.(next.reduce((s, d) => s + d.dueCards, 0));
        return next;
      });
    }
    return res;
  }

  async function handleDeleteCard(card: FlashcardItem) {
    setError(null);
    const res = await deleteCard(card.id);
    if (!res.ok) {
      setError(res.message);
      announceAssertive(res.message);
      return;
    }
    setCards((prev) => prev.filter((c) => c.id !== card.id));
    void refreshDecks();
    announcePolite('Flashcard deleted.');
  }

  function handleCardSaved(result: CreateFlashcardResult) {
    setDecks((prev) => {
      const exists = prev.some((d) => d.id === result.deck.id);
      const next = exists
        ? prev.map((d) => (d.id === result.deck.id ? result.deck : d))
        : [...prev, result.deck];
      onDueCountChange?.(next.reduce((s, d) => s + d.dueCards, 0));
      return next;
    });
    if (!activeDeckId || activeDeckId === result.card.deckId) {
      setCards((prev) => [result.card, ...prev]);
    }
  }

  function handleCardUpdated(updated: FlashcardItem) {
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setEditingCard(null);
    void refreshDecks();
  }

  const totalDue = decks.reduce((s, d) => s + d.dueCards, 0);
  const totalCards = decks.reduce((s, d) => s + d.totalCards, 0);
  const activeDeck = decks.find((d) => d.id === activeDeckId) ?? null;

  if (reviewSession) {
    return (
      <section
        id="bank-panel-flashcards"
        role="tabpanel"
        aria-labelledby="bank-tab-flashcards"
        className="rd-bank-panel"
      >
        <FlashcardReviewSession
          deckName={reviewSession.deckName}
          cards={reviewSession.cards}
          onRate={handleRateInSession}
          onExit={() => {
            setReviewSession(null);
            void refreshDecks();
          }}
        />
      </section>
    );
  }

  return (
    <section
      id="bank-panel-flashcards"
      role="tabpanel"
      aria-labelledby="bank-tab-flashcards"
      className="rd-bank-panel fc-hub"
    >
      <div className="fc-hub__bar">
        <div className="fc-hub__summary">
          <p className="fc-hub__kicker ui-num">
            {n(totalDue)} due · {n(totalCards)} {totalCards === 1 ? 'card' : 'cards'} across {n(decks.length)}{' '}
            {decks.length === 1 ? 'deck' : 'decks'}
          </p>
        </div>
        <div className="fc-hub__bar-actions">
          {totalDue > 0 ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              loading={reviewLoadingDeckId === '__all__'}
              onClick={() => void handleStartReview(null, true)}
            >
              <Play size={15} strokeWidth={2} aria-hidden="true" />
              <span>Review due ({n(totalDue)})</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => {
              setEditingCard(null);
              setComposerOpen((v) => !v);
            }}
          >
            <Plus size={15} strokeWidth={2} aria-hidden="true" />
            <span>New card</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={() => {
              setNewDeckOpen((v) => !v);
              setError(null);
            }}
          >
            <span>New deck</span>
          </Button>
        </div>
      </div>

      {error ? (
        <p className="fc-composer__error" role="alert">
          {error}
        </p>
      ) : null}

      {newDeckOpen ? (
        <div className="fc-inline-form">
          <label className="sr-only" htmlFor="fc-new-deck-name">
            New deck name
          </label>
          <input
            id="fc-new-deck-name"
            type="text"
            className="fc-composer__input"
            maxLength={MAX_DECK_NAME_LENGTH}
            value={newDeckName}
            disabled={deckBusy}
            placeholder="Deck name (e.g. Pharmacology, Antimicrobials)…"
            onChange={(event) => setNewDeckName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleCreateDeck();
              }
            }}
          />
          <div className="fc-inline-form__actions">
            <Button type="button" variant="primary" size="md" loading={deckBusy} onClick={() => void handleCreateDeck()}>
              Create deck
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={deckBusy}
              onClick={() => {
                setNewDeckOpen(false);
                setNewDeckName('');
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {composerOpen || editingCard ? (
        <FlashcardComposer
          key={editingCard ? editingCard.id : 'new-bank-card'}
          editingCard={editingCard}
          initialDecks={decks}
          sourceSubject={activeDeck?.name ?? null}
          actions={{
            listFlashcardDecksAction: listDecks,
            createFlashcardDeckAction: createDeck,
            createFlashcardAction: createCard,
            updateFlashcardAction: updateCard,
          }}
          onSaved={handleCardSaved}
          onUpdated={handleCardUpdated}
          onClose={() => {
            setComposerOpen(false);
            setEditingCard(null);
          }}
        />
      ) : null}

      {decksLoading ? (
        <p className="rd-meta rd-bank-empty">Loading flashcard decks…</p>
      ) : decks.length === 0 ? (
        <div className="student-stack rd-bank-empty">
          <EmptyState
            title="No flashcard decks yet."
            body="Highlight any rationale during practice or mock review and choose Create flashcard, or add a card here."
            action={
              <Button type="button" variant="primary" size="md" onClick={() => setComposerOpen(true)}>
                Create your first flashcard
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <ul className="fc-deck-grid" aria-label="Flashcard decks">
            {decks.map((deck) => {
              const isSelected = activeDeckId === deck.id;
              const isRenaming = renamingDeckId === deck.id;
              const isConfirmingDelete = confirmDeleteDeckId === deck.id;
              return (
                <li key={deck.id} className={`fc-deck-card${isSelected ? ' fc-deck-card--active' : ''}`}>
                  {isRenaming ? (
                    <div className="fc-deck-card__rename">
                      <label className="sr-only" htmlFor={`rename-deck-${deck.id}`}>
                        Rename deck {deck.name}
                      </label>
                      <input
                        id={`rename-deck-${deck.id}`}
                        type="text"
                        className="fc-composer__input"
                        maxLength={MAX_DECK_NAME_LENGTH}
                        value={renameValue}
                        disabled={deckBusy}
                        onChange={(event) => setRenameValue(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void handleRenameDeck(deck.id);
                          } else if (event.key === 'Escape') {
                            setRenamingDeckId(null);
                          }
                        }}
                      />
                      <div className="fc-deck-card__rename-actions">
                        <Button
                          type="button"
                          variant="primary"
                          size="md"
                          loading={deckBusy}
                          onClick={() => void handleRenameDeck(deck.id)}
                        >
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="md"
                          disabled={deckBusy}
                          onClick={() => setRenamingDeckId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="fc-deck-card__head">
                        <button
                          type="button"
                          className="fc-deck-card__title-btn ui-tactile"
                          aria-pressed={isSelected}
                          onClick={() => setActiveDeckId((prev) => (prev === deck.id ? null : deck.id))}
                        >
                          <span className="fc-deck-card__name">{deck.name}</span>
                          <span className="fc-deck-card__counts ui-num">
                            <span className={deck.dueCards > 0 ? 'fc-due-pill' : 'fc-done-pill'}>
                              {n(deck.dueCards)} due
                            </span>
                            <span className="rd-meta">
                              {n(deck.totalCards)} {deck.totalCards === 1 ? 'card' : 'cards'}
                            </span>
                          </span>
                        </button>
                      </div>

                      <div className="fc-deck-card__actions">
                        <Button
                          type="button"
                          variant={deck.dueCards > 0 ? 'primary' : 'secondary'}
                          size="md"
                          disabled={deck.totalCards === 0}
                          loading={reviewLoadingDeckId === deck.id}
                          onClick={() => void handleStartReview(deck, deck.dueCards > 0)}
                        >
                          <Play size={14} strokeWidth={2} aria-hidden="true" />
                          <span>{deck.dueCards > 0 ? `Review (${n(deck.dueCards)})` : 'Study all'}</span>
                        </Button>

                        {!preview && deck.totalCards > 0 ? (
                          <a
                            href={`/settings/export/anki?deckId=${encodeURIComponent(deck.id)}`}
                            download
                            className="fc-icon-link ui-tactile"
                            aria-label={`Export ${deck.name} as Anki .apkg`}
                            title="Export .apkg"
                          >
                            <Download size={15} strokeWidth={1.8} aria-hidden="true" />
                            <span>.apkg</span>
                          </a>
                        ) : null}

                        <button
                          type="button"
                          className="fc-icon-btn ui-tactile"
                          aria-label={`Rename ${deck.name}`}
                          onClick={() => {
                            setRenamingDeckId(deck.id);
                            setRenameValue(deck.name);
                            setConfirmDeleteDeckId(null);
                          }}
                        >
                          <Pencil size={15} strokeWidth={1.8} aria-hidden="true" />
                        </button>

                        <button
                          type="button"
                          className="fc-icon-btn ui-tactile fc-icon-btn--danger"
                          aria-label={`Delete ${deck.name}`}
                          onClick={() => {
                            setConfirmDeleteDeckId((prev) => (prev === deck.id ? null : deck.id));
                            setRenamingDeckId(null);
                          }}
                        >
                          <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                      </div>

                      {isConfirmingDelete ? (
                        <div className="fc-deck-card__confirm" role="alert">
                          <span>
                            Delete “{deck.name}” and its {n(deck.totalCards)} {deck.totalCards === 1 ? 'card' : 'cards'}?
                          </span>
                          <div className="fc-deck-card__confirm-btns">
                            <Button
                              type="button"
                              variant="danger-ghost"
                              size="md"
                              loading={deckBusy}
                              onClick={() => void handleDeleteDeck(deck.id)}
                            >
                              Delete
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="md"
                              disabled={deckBusy}
                              onClick={() => setConfirmDeleteDeckId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="fc-cards-section">
            <div className="fc-cards-section__head">
              <h2 className="fc-cards-section__title">
                {activeDeck ? `${activeDeck.name} cards` : 'All flashcards'}
              </h2>
              <div className="fc-search-wrap">
                <Search size={15} className="fc-search-wrap__icon" aria-hidden="true" />
                <label className="sr-only" htmlFor="fc-card-search">
                  Search flashcards
                </label>
                <input
                  id="fc-card-search"
                  type="search"
                  className="fc-search-wrap__input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search cards…"
                />
              </div>
            </div>

            {cardsLoading ? (
              <p className="rd-meta">Loading cards…</p>
            ) : cards.length === 0 ? (
              <p className="rd-meta">
                {debouncedQuery
                  ? `No flashcards match “${debouncedQuery}”.`
                  : activeDeck
                    ? `No cards in ${activeDeck.name} yet.`
                    : 'No flashcards yet.'}
              </p>
            ) : (
              <ul className="fc-card-list" aria-label="Flashcards list">
                {cards.map((card) => (
                  <li key={card.id} className="fc-card-row">
                    <div className="fc-card-row__meta">
                      <span className="fc-type-pill">
                        <Layers size={12} strokeWidth={1.8} aria-hidden="true" />
                        <span>{card.cardType === 'cloze' ? 'Cloze' : 'Basic'}</span>
                      </span>
                      <span className="rd-meta">{card.deckName}</span>
                      <span className="rd-meta ui-num">Due {card.dueOn}</span>
                    </div>

                    <p className="fc-card-row__front">
                      {card.cardType === 'cloze'
                        ? parseClozeSegments(card.front).map((seg, idx) =>
                            seg.kind === 'cloze' ? (
                              <mark key={idx} className="fc-cloze-revealed">
                                {seg.answer}
                              </mark>
                            ) : (
                              <span key={idx}>{seg.text}</span>
                            ),
                          )
                        : card.front}
                    </p>

                    {card.back ? <p className="fc-card-row__back">{card.back}</p> : null}

                    <div className="fc-card-row__foot">
                      {card.sourceTitle ? (
                        <span className="rd-meta">
                          From:{' '}
                          {card.sourceSubject ? (
                            <Link href={`/bank/${encodeURIComponent(card.sourceSubject)}`} className="rd-link">
                              {card.sourceTitle}
                            </Link>
                          ) : (
                            card.sourceTitle
                          )}
                        </span>
                      ) : (
                        <span />
                      )}
                      <div className="fc-card-row__actions">
                        <button
                          type="button"
                          className="fc-icon-btn ui-tactile"
                          aria-label="Edit flashcard"
                          onClick={() => {
                            setEditingCard(card);
                            setComposerOpen(false);
                          }}
                        >
                          <Pencil size={14} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="fc-icon-btn ui-tactile fc-icon-btn--danger"
                          aria-label="Delete flashcard"
                          onClick={() => void handleDeleteCard(card)}
                        >
                          <Trash2 size={14} strokeWidth={1.8} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
