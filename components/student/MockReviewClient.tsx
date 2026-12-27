'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {BookmarkButton} from '../ui/BookmarkButton';
import {Chip} from '../ui/Chip';
import {LinkButton} from '../ui/Button';
import {OptionButton} from '../ui/OptionButton';
import {useAnnouncer} from '../ui/LiveRegion';
import {ChevronRight, StickyNote} from 'lucide-react';
import type {StudentActions} from './actions';
import {useStudentActions} from './actions-context';
import {BookmarkTagBar} from './BookmarkTagBar';
import {QuestionIssueForm} from './QuestionIssueForm';
import {QuestionNoteEditor, QuestionNotePreview} from './QuestionNoteEditor';
import {useShortcutsEnabled} from './shortcuts-pref';
import {PRESET_BOOKMARK_TAGS, type BookmarkTag} from '../../lib/bookmark-tags';
import type {MockReviewItem} from '../../lib/traps';
import {NEET_PG_TARGET_SEC, classifyPace, formatQuestionDuration} from '../../lib/pacing';

type ReviewFilter = 'all' | 'wrong' | 'skipped' | 'marked' | 'correct' | 'slow' | 'rushed_wrong';
type MockReviewActions = Pick<StudentActions, 'toggleSavedItemAction' | 'saveQuestionNoteAction'> &
  Partial<Pick<StudentActions, 'listBookmarkTagsAction' | 'createBookmarkTagAction' | 'toggleSavedItemTagAction'>>;

const letter = (i: number) => String.fromCharCode(65 + i);

function joinLetters(indices: number[]): string {
  const letters = indices.map(letter);
  if (letters.length <= 1) return letters.join('');
  if (letters.length === 2) return `${letters[0]} and ${letters[1]}`;
  return `${letters.slice(0, -1).join(', ')} and ${letters[letters.length - 1]}`;
}
const CONFIDENCE: Record<'sure' | 'unsure' | 'guess', string> = {sure: 'Sure', unsure: 'Unsure', guess: 'Guess'};
const OUTCOME_LABEL: Record<MockReviewItem['outcome'], string> = {
  wrong: 'Wrong',
  skipped: 'Skipped',
  correct: 'Correct',
};

function itemPace(it: MockReviewItem) {
  return classifyPace(it.elapsedMs, it.targetSeconds ?? NEET_PG_TARGET_SEC, it.outcome);
}

function isEditableOrFormTarget(target: HTMLElement | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest(
      'input,select,textarea,[contenteditable=true],[contenteditable=""],.mp-note-panel,.mp-review-card__report',
    ),
  );
}

export function MockReviewClient({
  sessionId,
  items,
  preview = false,
  actions,
}: {
  sessionId: string;
  items: ReadonlyArray<MockReviewItem>;
  preview?: boolean;
  actions?: MockReviewActions;
}) {
  const {actions: ctxActions} = useStudentActions();
  const act: MockReviewActions = actions ?? ctxActions;
  const listBookmarkTagsAction = act.listBookmarkTagsAction ?? ctxActions.listBookmarkTagsAction;
  const createBookmarkTagAction = act.createBookmarkTagAction ?? ctxActions.createBookmarkTagAction;
  const toggleSavedItemTagAction = act.toggleSavedItemTagAction ?? ctxActions.toggleSavedItemTagAction;
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const hasInteractedRef = useRef(false);
  const cardRefs = useRef<Array<HTMLLIElement | null>>([]);

  const [savedByItemId, setSavedByItemId] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    for (const it of items) map[it.itemId] = Boolean(it.saved);
    return map;
  });
  const [saveBusyByItemId, setSaveBusyByItemId] = useState<Record<string, boolean>>({});
  const [saveErrorByItemId, setSaveErrorByItemId] = useState<Record<string, string | null>>({});

  const [bookmarkTags, setBookmarkTags] = useState<BookmarkTag[]>(() =>
    PRESET_BOOKMARK_TAGS.map((p) => ({key: p.key, label: p.label, isPreset: true, count: 0})),
  );
  const tagsLoadedRef = useRef(false);
  const [tagsByItemId, setTagsByItemId] = useState<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const it of items) map[it.itemId] = Array.isArray(it.tags) ? it.tags : [];
    return map;
  });
  const [tagBusyByItemKey, setTagBusyByItemKey] = useState<Record<string, Record<string, boolean>>>({});
  const [tagErrorByItemId, setTagErrorByItemId] = useState<Record<string, string | null>>({});

  useEffect(() => {
    const anySaved = Object.values(savedByItemId).some(Boolean);
    if (!anySaved || tagsLoadedRef.current) return;
    tagsLoadedRef.current = true;
    let alive = true;
    void listBookmarkTagsAction(null, 'any').then((r) => {
      if (!alive) return;
      if (r.ok && r.data?.tags?.length) setBookmarkTags(r.data.tags);
      else tagsLoadedRef.current = false;
    });
    return () => {
      alive = false;
    };
  }, [listBookmarkTagsAction, savedByItemId]);

  const [notesByItemId, setNotesByItemId] = useState<Record<string, string | null>>(() => {
    const map: Record<string, string | null> = {};
    for (const it of items) map[it.itemId] = it.note ?? null;
    return map;
  });
  const [noteOpenByItemId, setNoteOpenByItemId] = useState<Record<string, boolean>>({});
  const [noteBusyByItemId, setNoteBusyByItemId] = useState<Record<string, boolean>>({});
  const [noteErrorByItemId, setNoteErrorByItemId] = useState<Record<string, string | null>>({});
  const [othersOpenByItemId, setOthersOpenByItemId] = useState<Record<string, boolean>>({});

  const counts = useMemo(() => {
    let wrong = 0;
    let skipped = 0;
    let marked = 0;
    let correct = 0;
    let sureMisses = 0;
    let slow = 0;
    let rushedWrong = 0;
    for (const it of items) {
      if (it.outcome === 'wrong') {
        wrong += 1;
        if (it.confidence === 'sure') sureMisses += 1;
      } else if (it.outcome === 'skipped') {
        skipped += 1;
      } else if (it.outcome === 'correct') {
        correct += 1;
      }
      if (it.marked) marked += 1;
      const pace = itemPace(it);
      if (pace === 'overtime') slow += 1;
      if (pace === 'rushed_wrong') rushedWrong += 1;
    }
    return {all: items.length, wrong, skipped, marked, correct, sureMisses, slow, rushedWrong};
  }, [items]);

  const visible = useMemo(() => {
    switch (filter) {
      case 'wrong':
        return items.filter((it) => it.outcome === 'wrong');
      case 'skipped':
        return items.filter((it) => it.outcome === 'skipped');
      case 'marked':
        return items.filter((it) => it.marked);
      case 'correct':
        return items.filter((it) => it.outcome === 'correct');
      case 'slow':
        return items.filter((it) => itemPace(it) === 'overtime');
      case 'rushed_wrong':
        return items.filter((it) => itemPace(it) === 'rushed_wrong');
      default:
        return items;
    }
  }, [filter, items]);

  useEffect(() => {
    cardRefs.current.length = visible.length;
  }, [visible.length]);

  useEffect(() => {
    if (!shortcutsEnabled || visible.length === 0) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (document.querySelector('[data-reading-popover="true"]')) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (isEditableOrFormTarget(target)) return;

      const lower = event.key.toLowerCase();
      const direction = lower === 'j' || lower === 'n' ? 1 : lower === 'k' || lower === 'p' ? -1 : 0;
      if (direction === 0) return;

      const cards = cardRefs.current.slice(0, visible.length);
      const activeEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const currentIdx = activeEl
        ? cards.findIndex((card) => Boolean(card && (card === activeEl || card.contains(activeEl))))
        : -1;

      const nextIdx =
        currentIdx === -1
          ? direction > 0
            ? 0
            : visible.length - 1
          : Math.max(0, Math.min(visible.length - 1, currentIdx + direction));

      const nextCard = cards[nextIdx];
      if (!nextCard) return;

      event.preventDefault();
      nextCard.focus({preventScroll: true});
      const reducedMotion =
        typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      nextCard.scrollIntoView({block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth'});
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsEnabled, visible.length]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    if (visible.length === 0) {
      announcePolite('No questions match this filter.');
    } else {
      announcePolite(`Showing ${visible.length} ${visible.length === 1 ? 'question' : 'questions'}.`);
    }
  }, [filter, visible.length, announcePolite]);
  async function handleToggleSave(itemId: string) {
    if (saveBusyByItemId[itemId]) return;
    setSaveErrorByItemId((prev) => ({...prev, [itemId]: null}));
    if (preview) {
      setSavedByItemId((prev) => {
        const next = !prev[itemId];
        announcePolite(next ? 'Question saved.' : 'Removed from saved.');
        if (!next) setTagsByItemId((tags) => ({...tags, [itemId]: []}));
        return {...prev, [itemId]: next};
      });
      return;
    }
    setSaveBusyByItemId((prev) => ({...prev, [itemId]: true}));
    try {
      const r = await act.toggleSavedItemAction(itemId);
      if (!r.ok) {
        setSaveErrorByItemId((prev) => ({...prev, [itemId]: r.message}));
        announceAssertive(r.message);
        return;
      }
      setSavedByItemId((prev) => ({...prev, [itemId]: r.data.saved}));
      if (!r.data.saved) {
        setTagsByItemId((prev) => ({...prev, [itemId]: []}));
        setTagErrorByItemId((prev) => ({...prev, [itemId]: null}));
      }
      announcePolite(r.data.saved ? 'Question saved.' : 'Removed from saved.');
    } finally {
      setSaveBusyByItemId((prev) => ({...prev, [itemId]: false}));
    }
  }

  async function handleToggleTag(itemId: string, tagKey: string) {
    if (tagBusyByItemKey[itemId]?.[tagKey]) return;
    setTagErrorByItemId((prev) => ({...prev, [itemId]: null}));
    setTagBusyByItemKey((prev) => ({...prev, [itemId]: {...(prev[itemId] ?? {}), [tagKey]: true}}));
    try {
      const r = await toggleSavedItemTagAction(itemId, tagKey);
      if (!r.ok) {
        setTagErrorByItemId((prev) => ({...prev, [itemId]: r.message}));
        return;
      }
      setTagsByItemId((prev) => ({...prev, [itemId]: r.data.tags}));
    } finally {
      setTagBusyByItemKey((prev) => ({...prev, [itemId]: {...(prev[itemId] ?? {}), [tagKey]: false}}));
    }
  }

  async function handleCreateTag(
    itemId: string,
    label: string,
  ): Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}> {
    setTagErrorByItemId((prev) => ({...prev, [itemId]: null}));
    const created = await createBookmarkTagAction(label);
    if (!created.ok) return {ok: false, message: created.message};
    setBookmarkTags((prev) => (prev.some((t) => t.key === created.data.key) ? prev : [...prev, created.data]));
    const attached = await toggleSavedItemTagAction(itemId, created.data.key);
    if (attached.ok) {
      setTagsByItemId((prev) => ({...prev, [itemId]: attached.data.tags}));
    } else {
      setTagErrorByItemId((prev) => ({...prev, [itemId]: attached.message}));
    }
    return {ok: true, tag: created.data};
  }

  function handleToggleNote(itemId: string) {
    setNoteOpenByItemId((prev) => ({...prev, [itemId]: !prev[itemId]}));
    setNoteErrorByItemId((prev) => ({...prev, [itemId]: null}));
  }

  async function handleSaveNote(itemId: string, text: string): Promise<boolean> {
    if (noteBusyByItemId[itemId]) return false;
    const trimmed = text.trim();
    setNoteErrorByItemId((prev) => ({...prev, [itemId]: null}));
    if (preview) {
      setNotesByItemId((prev) => ({...prev, [itemId]: trimmed || null}));
      return true;
    }
    setNoteBusyByItemId((prev) => ({...prev, [itemId]: true}));
    try {
      const r = await act.saveQuestionNoteAction(itemId, trimmed);
      if (!r.ok) {
        setNoteErrorByItemId((prev) => ({...prev, [itemId]: r.message}));
        return false;
      }
      setNotesByItemId((prev) => ({...prev, [itemId]: r.data.note}));
      return true;
    } finally {
      setNoteBusyByItemId((prev) => ({...prev, [itemId]: false}));
    }
  }

  const filters: ReadonlyArray<{id: ReviewFilter; label: string; count: number}> = [
    {id: 'all', label: 'All', count: counts.all},
    {id: 'wrong', label: 'Wrong', count: counts.wrong},
    {id: 'skipped', label: 'Skipped', count: counts.skipped},
    {id: 'marked', label: 'Marked', count: counts.marked},
    {id: 'correct', label: 'Correct', count: counts.correct},
    {id: 'slow', label: 'Slow', count: counts.slow},
    {id: 'rushed_wrong', label: 'Rushed wrong', count: counts.rushedWrong},
  ];

  return (
    <>
      <p className="ui-small student-muted ui-num">
        {counts.all} {counts.all === 1 ? 'question' : 'questions'} · {counts.wrong} wrong, {counts.skipped} skipped, {counts.correct} correct
        {counts.sureMisses > 0 ? ` · ${counts.sureMisses} Sure misses shown first` : ''}.
      </p>

      <div className="mp-review-filters" role="group" aria-label="Filter review questions">
        {filters.map((f) => (
          <Chip
            key={f.id}
            selected={filter === f.id}
            showCheck={false}
            count={`(${f.count})`}
            onClick={() => {
              hasInteractedRef.current = true;
              setFilter(f.id);
            }}
          >
            {f.label}
          </Chip>
        ))}
      </div>

      {counts.sureMisses > 0 ? (
        <LinkButton href={`/practice?mock=${sessionId}`} size="lg" className="student-cta">
          Practise the Sure misses
        </LinkButton>
      ) : null}

      {visible.length === 0 ? (
        <section className="ui-card student-section">
          <p className="ui-small student-muted">No questions match this filter.</p>
        </section>
      ) : (
        <ol className="mp-review-list" aria-label="Mock review questions">
          {visible.map((it, idx) => {
            const pace = itemPace(it);
            const hasTime = typeof it.elapsedMs === 'number' && Number.isFinite(it.elapsedMs);
            const durationText = hasTime ? formatQuestionDuration(it.elapsedMs) : null;
            const paceSuffix =
              pace === 'overtime' ? ' · Slow' : pace === 'rushed_wrong' ? ' · Rushed' : '';
            const isSaved = Boolean(savedByItemId[it.itemId]);
            const saveBusy = Boolean(saveBusyByItemId[it.itemId]);
            const saveError = saveErrorByItemId[it.itemId] ?? null;
            const noteText = notesByItemId[it.itemId] ?? null;
            const isNoteOpen = Boolean(noteOpenByItemId[it.itemId]);
            const noteBusy = Boolean(noteBusyByItemId[it.itemId]);
            const noteError = noteErrorByItemId[it.itemId] ?? null;
            const othersOpen = Boolean(othersOpenByItemId[it.itemId]);
            const otherDistractors = it.options
              .map((o, index) => ({index, rationale: o.rationale?.trim() ?? ''}))
              .filter(
                ({index, rationale}) =>
                  !it.answerIndices.includes(index) &&
                  !it.selectedIndices.includes(index) &&
                  rationale.length > 0,
              );
            const itemLabel = `Q${it.itemIndex + 1}, ${it.title}`;
            return (
              <li
                key={it.itemIndex}
                ref={(node) => {
                  cardRefs.current[idx] = node;
                }}
                tabIndex={-1}
                className="ui-card student-section mp-review-card"
              >
                <div className="mp-review-card__meta">
                  <p className="ui-small student-muted ui-num">
                    Q{it.itemIndex + 1} · Section {it.sectionIndex + 1} · {it.subject} · {it.title}
                    {it.confidence ? ` · ${CONFIDENCE[it.confidence]}` : ''}
                  </p>
                  <div className="mp-review-card__badges">
                    <span className="mp-review-badge ui-small" data-outcome={it.outcome}>
                      {OUTCOME_LABEL[it.outcome]}
                    </span>
                    {durationText ? (
                      <span
                        className="mp-review-badge ui-small ui-num"
                        data-pace={pace === 'overtime' ? 'slow' : pace === 'rushed_wrong' ? 'rushed' : 'ok'}
                      >
                        {durationText}{paceSuffix}
                      </span>
                    ) : null}
                    {it.marked ? (
                      <span className="mp-review-badge ui-small" data-outcome="marked">
                        Marked
                      </span>
                    ) : null}
                  </div>
                </div>
                <p className="q2-stem">{it.stem}</p>
                <div className="q2-options q2-options--compact" role="list">
                  {it.options.map((o, i) => {
                    const isKey = it.answerIndices.includes(i);
                    const picked = it.selectedIndices.includes(i);
                    return (
                      <div role="listitem" key={i}>
                        <OptionButton
                          letter={letter(i)}
                          state={isKey ? 'correct' : picked ? 'wrong' : 'dimmed'}
                          disabled
                          compact
                        >
                          {o.text}
                        </OptionButton>
                        {o.rationale && (isKey || picked) ? (
                          <section className={isKey ? 'q2-why q2-why--ok' : 'q2-why q2-why--wrong'}>
                            <p>
                              <strong>{isKey ? `Why ${letter(i)}.` : `Why not ${letter(i)}.`}</strong> {o.rationale}
                            </p>
                          </section>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                {otherDistractors.length > 0 ? (
                  <div className="q2-others">
                    <button
                      type="button"
                      className="q2-others__toggle"
                      aria-expanded={othersOpen}
                      onClick={() =>
                        setOthersOpenByItemId((prev) => ({...prev, [it.itemId]: !prev[it.itemId]}))
                      }
                    >
                      <ChevronRight
                        size={15}
                        className={`q2-others__chev${othersOpen ? ' q2-others__chev--open' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Why not {joinLetters(otherDistractors.map((d) => d.index))}</span>
                    </button>
                    {othersOpen ? (
                      <div className="q2-others__list">
                        {otherDistractors.map(({index, rationale}) => (
                          <section key={`other-${index}`} className="q2-why q2-why--other">
                            <p>
                              <strong>Why not {letter(index)}.</strong> {rationale}
                            </p>
                          </section>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <hr className="mp-review-card__rule" />
                <div className="mp-review-card__actions">
                  <div className="mp-review-card__primary-actions">
                    <BookmarkButton
                      saved={isSaved}
                      busy={saveBusy}
                      itemLabel={itemLabel}
                      onClick={() => void handleToggleSave(it.itemId)}
                    />
                    <button
                      type="button"
                      className="mp-note-btn"
                      aria-expanded={isNoteOpen}
                      aria-label={`Note for ${itemLabel}`}
                      onClick={() => handleToggleNote(it.itemId)}
                    >
                      <StickyNote size={16} strokeWidth={1.7} aria-hidden="true" />
                      <span>Note</span>
                    </button>
                  </div>
                  {it.versionId ? (
                    <div className="mp-review-card__report">
                      <QuestionIssueForm itemId={it.itemId} versionId={it.versionId} />
                    </div>
                  ) : null}
                </div>
                {saveError ? (
                  <p className="mp-note-panel__error ui-small" role="alert">
                    {saveError}
                  </p>
                ) : null}
                {isSaved ? (
                  <BookmarkTagBar
                    assignedTags={tagsByItemId[it.itemId] ?? []}
                    availableTags={bookmarkTags}
                    busyTags={tagBusyByItemKey[it.itemId]}
                    error={tagErrorByItemId[it.itemId] ?? null}
                    onToggleTag={(tagKey) => handleToggleTag(it.itemId, tagKey)}
                    onCreateTag={(label) => handleCreateTag(it.itemId, label)}
                  />
                ) : null}
                {isNoteOpen ? (
                  <QuestionNoteEditor
                    note={noteText}
                    busy={noteBusy}
                    error={noteError}
                    itemLabel={itemLabel}
                    onSave={(text) => handleSaveNote(it.itemId, text)}
                    onClose={() => handleToggleNote(it.itemId)}
                  />
                ) : noteText ? (
                  <QuestionNotePreview
                    note={noteText}
                    itemLabel={itemLabel}
                    onEdit={() => handleToggleNote(it.itemId)}
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      <LinkButton href="/mock" variant="secondary">Back to Timed mock</LinkButton>
    </>
  );
}
