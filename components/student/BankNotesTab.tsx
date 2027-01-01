'use client';

import {useEffect, useRef, useState} from 'react';
import {Search} from 'lucide-react';
import {Button, LinkButton} from '../ui/Button';
import {EmptyState} from '../ui/EmptyState';
import {useAnnouncer} from '../ui/LiveRegion';
import type {BankSubject, QuestionNoteCursor, QuestionNoteListItem} from '../../lib/traps';
import {PAGE_FETCH_SIZE} from '../../lib/paged-run';
import {formatRelativeTime} from '../../lib/custom-runs';
import {formatStemPreview, type BankTab} from '../../lib/bank-tabs';
import type {BankHubActions} from './BankHub';
import {useStudentActions} from './actions-context';
import {QuestionNoteEditor, QuestionNotePreview} from './QuestionNoteEditor';

const n = (x: number) => x.toLocaleString('en-IN');

function formatNoteUpdated(iso: string, nowMs?: number): string {
  const rel = formatRelativeTime(iso, nowMs);
  if (!rel) return '';
  if (rel === 'Yesterday') return 'Updated yesterday';
  return `Updated ${rel}`;
}

export function BankNotesTab({
  subjects,
  notesCount,
  nowMs,
  preview,
  act,
  onSelectTab,
  onNotesCountChange,
}: {
  subjects: BankSubject[];
  notesCount: number;
  nowMs?: number;
  preview: boolean;
  act: BankHubActions;
  onSelectTab: (next: BankTab) => void;
  onNotesCountChange: (updater: number | ((prev: number) => number)) => void;
}) {
  const {actions: ctxActions} = useStudentActions();
  const {announceAssertive, announcePolite} = useAnnouncer();

  const [notesSubject, setNotesSubject] = useState<string>('');
  const [notesQuery, setNotesQuery] = useState<string>('');
  const [notesDebouncedQuery, setNotesDebouncedQuery] = useState<string>('');
  const [notesItems, setNotesItems] = useState<QuestionNoteListItem[]>([]);
  const [notesTotalMatching, setNotesTotalMatching] = useState<number>(notesCount);
  const [notesNextCursor, setNotesNextCursor] = useState<QuestionNoteCursor | null>(null);
  const [notesHasMore, setNotesHasMore] = useState(false);
  const [notesLoadedScope, setNotesLoadedScope] = useState<string | null>(null);
  const [notesLoading, setNotesLoading] = useState(() => notesCount > 0);
  const [notesLoadingMore, setNotesLoadingMore] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [notesRetryCount, setNotesRetryCount] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteBusyId, setNoteBusyId] = useState<string | null>(null);
  const [noteErrorByItemId, setNoteErrorByItemId] = useState<Record<string, string | null>>({});
  const notesRequestRef = useRef(0);
  const notesItemsRef = useRef<QuestionNoteListItem[]>(notesItems);
  notesItemsRef.current = notesItems;
  const notesPanelRef = useRef<HTMLElement | null>(null);
  const notesEditBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingNotesFocusRef = useRef<{type: 'item'; itemId: string} | {type: 'empty'} | null>(null);

  // Debounce keyword search input before hitting the server.
  useEffect(() => {
    const trimmed = notesQuery.trim();
    if (trimmed === notesDebouncedQuery) return;
    const timer = window.setTimeout(() => {
      setNotesDebouncedQuery(trimmed);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [notesQuery, notesDebouncedQuery]);

  // Lazy-load and server-search the first page of personal notes.
  useEffect(() => {
    const scopeKey = `${notesSubject}\0${notesDebouncedQuery}`;
    if (notesCount === 0 && !notesSubject && !notesDebouncedQuery) {
      setNotesItems([]);
      setNotesTotalMatching(0);
      setNotesNextCursor(null);
      setNotesHasMore(false);
      setNotesLoadedScope(scopeKey);
      return;
    }
    if (notesLoadedScope === scopeKey) return;

    const searchNotes =
      act.searchQuestionNotesAction ?? ctxActions.searchQuestionNotesAction;
    const reqId = ++notesRequestRef.current;
    setNotesLoading(true);
    setNotesLoadingMore(false);
    setNotesError(null);
    announcePolite(notesDebouncedQuery ? 'Searching personal notes…' : 'Loading personal notes…');

    void searchNotes({
      query: notesDebouncedQuery || null,
      subject: notesSubject || null,
      limit: PAGE_FETCH_SIZE,
    })
      .then((res) => {
        if (reqId !== notesRequestRef.current) return;
        setNotesLoading(false);
        if (!res.ok) {
          setNotesError(res.message);
          announceAssertive(res.message);
          return;
        }
        setNotesItems(res.data.items);
        setNotesTotalMatching(res.data.totalMatching);
        onNotesCountChange(res.data.totalNotes);
        setNotesNextCursor(res.data.nextCursor);
        setNotesHasMore(res.data.hasMore);
        setNotesLoadedScope(scopeKey);
        if (res.data.items.length === 0) {
          if (notesDebouncedQuery) {
            announcePolite(`No personal notes match “${notesDebouncedQuery}”.`);
          } else if (notesSubject) {
            announcePolite(`No personal notes in ${notesSubject}.`);
          } else {
            announcePolite('No personal notes found.');
          }
        } else {
          announcePolite(
            `Loaded ${res.data.items.length} of ${res.data.totalMatching} personal ${res.data.totalMatching === 1 ? 'note' : 'notes'}.`,
          );
        }
      })
      .catch(() => {
        if (reqId !== notesRequestRef.current) return;
        const msg = 'Could not load personal notes. Try again.';
        setNotesLoading(false);
        setNotesError(msg);
        announceAssertive(msg);
      });
  }, [notesSubject, notesDebouncedQuery, notesLoadedScope, notesCount, act, ctxActions, notesRetryCount, announcePolite, announceAssertive, onNotesCountChange]);

  // Restore focus cleanly after clearing a note.
  useEffect(() => {
    const target = pendingNotesFocusRef.current;
    if (!target) return;
    pendingNotesFocusRef.current = null;
    if (target.type === 'item') {
      const btn = notesEditBtnRefs.current.get(target.itemId);
      if (btn) {
        btn.focus();
        return;
      }
    }
    const fallback = notesPanelRef.current?.querySelector<HTMLElement>(
      '.ui-empty__action button, .ui-empty__action a, .rd-bank-empty button, .rd-saved-more button, .rd-notes-toolbar a, .rd-notes-toolbar button:not(:disabled), .rd-notes-toolbar input',
    );
    fallback?.focus();
  }, [notesItems, notesCount, notesSubject, notesHasMore]);

  async function loadMoreNotes() {
    if (!notesHasMore || !notesNextCursor || notesLoadingMore) return;
    const searchNotes =
      act.searchQuestionNotesAction ?? ctxActions.searchQuestionNotesAction;

    const reqId = ++notesRequestRef.current;
    setNotesLoadingMore(true);
    setNotesError(null);
    announcePolite('Loading more personal notes…');

    try {
      const res = await searchNotes({
        query: notesDebouncedQuery || null,
        subject: notesSubject || null,
        afterUpdatedAt: notesNextCursor.updatedAt,
        afterItemId: notesNextCursor.itemId,
        limit: PAGE_FETCH_SIZE,
      });

      if (reqId !== notesRequestRef.current) return;
      if (!res.ok) {
        setNotesError(res.message);
        announceAssertive(res.message);
        return;
      }

      const seen = new Set(notesItemsRef.current.map((item) => item.itemId));
      const addedCount = res.data.items.filter((item) => !seen.has(item.itemId)).length;
      setNotesItems((prev) => {
        const prevSeen = new Set(prev.map((item) => item.itemId));
        const added = res.data.items.filter((item) => !prevSeen.has(item.itemId));
        return [...prev, ...added];
      });
      setNotesTotalMatching(res.data.totalMatching);
      onNotesCountChange(res.data.totalNotes);
      setNotesNextCursor(res.data.nextCursor);
      setNotesHasMore(res.data.hasMore);
      announcePolite(
        addedCount > 0
          ? `Loaded ${addedCount} more personal ${addedCount === 1 ? 'note' : 'notes'}.`
          : 'No more personal notes to load.',
      );
    } catch {
      if (reqId !== notesRequestRef.current) return;
      const msg = 'Could not load more personal notes. Try again.';
      setNotesError(msg);
      announceAssertive(msg);
    } finally {
      if (reqId === notesRequestRef.current) {
        setNotesLoadingMore(false);
      }
    }
  }

  async function handleSaveNote(itemId: string, text: string): Promise<boolean> {
    if (noteBusyId === itemId) return false;
    const trimmed = text.trim();
    setNoteErrorByItemId((prev) => ({...prev, [itemId]: null}));

    let savedNote: string | null = trimmed || null;
    let savedUpdatedAt: string | null = trimmed ? new Date().toISOString() : null;

    if (!preview) {
      const saveNote = act.saveQuestionNoteAction ?? ctxActions.saveQuestionNoteAction;
      setNoteBusyId(itemId);
      try {
        const res = await saveNote(itemId, trimmed);
        if (!res.ok) {
          setNoteErrorByItemId((prev) => ({...prev, [itemId]: res.message}));
          return false;
        }
        savedNote = res.data.note;
        savedUpdatedAt = res.data.updatedAt;
      } finally {
        setNoteBusyId(null);
      }
    }

    if (!savedNote) {
      const current = notesItemsRef.current;
      const idx = current.findIndex((item) => item.itemId === itemId);
      const removedItem = idx >= 0 ? current[idx] : null;
      const remaining = current.filter((item) => item.itemId !== itemId);
      if (remaining.length > 0) {
        const nextFocusItem = remaining[idx] ?? remaining[remaining.length - 1];
        pendingNotesFocusRef.current = {type: 'item', itemId: nextFocusItem.itemId};
      } else {
        pendingNotesFocusRef.current = {type: 'empty'};
      }
      setNotesItems(remaining);
      onNotesCountChange((prev) => Math.max(0, prev - 1));
      setNotesTotalMatching((prev) => Math.max(0, prev - 1));
      setEditingNoteId(null);
      announcePolite(
        removedItem ? `Cleared note for ${removedItem.title}.` : 'Personal note cleared.',
      );
    } else {
      setNotesItems((prev) => {
        const existing = prev.find((item) => item.itemId === itemId);
        if (!existing) return prev;
        const updated: QuestionNoteListItem = {
          ...existing,
          note: savedNote!,
          updatedAt: savedUpdatedAt ?? existing.updatedAt,
        };
        return [updated, ...prev.filter((item) => item.itemId !== itemId)];
      });
      setEditingNoteId(null);
    }

    return true;
  }

  const notesPracticeHref = notesSubject
    ? `/bank/practice?custom=1&sources=noted&subjects=${encodeURIComponent(notesSubject)}`
    : '/bank/practice?custom=1&sources=noted';

  const notesLoadedSubject =
    notesLoadedScope === null ? null : notesLoadedScope.slice(0, notesLoadedScope.indexOf('\0'));
  const notesSubjectScopePending =
    (notesCount > 0 || Boolean(notesSubject)) &&
    (notesLoadedSubject !== notesSubject || (notesLoading && !notesDebouncedQuery));
  const hasPracticeableNotes = notesDebouncedQuery ? notesCount > 0 : notesTotalMatching > 0;

  const notesPracticeDisabled =
    !hasPracticeableNotes || notesSubjectScopePending || Boolean(notesError);

  const notesPracticeLabel = notesDebouncedQuery
    ? notesSubject
      ? `Practise all noted in ${notesSubject}`
      : `Practise all noted (${n(notesCount)})`
    : notesSubject
      ? `Practise noted in ${notesSubject}`
      : `Practise noted (${n(notesCount)})`;

  return (
    <section
      ref={notesPanelRef}
      id="bank-panel-notes"
      role="tabpanel"
      aria-labelledby="bank-tab-notes"
      className="rd-bank-panel"
    >
      {notesCount === 0 && !notesSubject && !notesDebouncedQuery ? (
        <div className="student-stack rd-saved-wrap">
          <EmptyState
            title="No personal notes yet."
            body="Add a short mnemonic or rule on any question during practice or mock review to build your searchable revision notebook here."
            action={
              <Button variant="secondary" onClick={() => onSelectTab('subjects')}>
                Browse subjects
              </Button>
            }
          />
        </div>
      ) : (
        <div className="rd-saved-wrap">
          <div className="rd-notes-toolbar">
            {notesPracticeDisabled ? (
              <Button variant="primary" size="md" className="ui-num" disabled>
                {notesPracticeLabel}
              </Button>
            ) : (
              <LinkButton href={notesPracticeHref} variant="primary" size="md" className="ui-num">
                {notesPracticeLabel}
              </LinkButton>
            )}
            <div className="rd-bank-search rd-notes-toolbar__search">
              <Search size={18} className="rd-bank-search__icon" aria-hidden="true" focusable="false" />
              <input
                type="search"
                className="rd-bank-search__input"
                value={notesQuery}
                onChange={(e) => setNotesQuery(e.target.value)}
                placeholder="Search notes, concepts, or stems"
                aria-label="Search personal notes"
                autoComplete="off"
              />
              {notesQuery ? (
                <button
                  type="button"
                  className="rd-bank-search__clear"
                  onClick={() => {
                    setNotesQuery('');
                    setNotesDebouncedQuery('');
                  }}
                  aria-label="Clear search"
                >
                  ×
                </button>
              ) : null}
            </div>
            {subjects.length > 1 ? (
              <label className="rd-saved-filter">
                <span className="sr-only">Filter personal notes by subject</span>
                <select
                  className="ui-input rd-saved-filter__select"
                  value={notesSubject}
                  onChange={(e) => {
                    setNotesSubject(e.target.value);
                    setNotesLoadedScope(null);
                  }}
                  aria-label="Filter personal notes by subject"
                >
                  <option value="">All subjects</option>
                  {subjects.map((s) => (
                    <option key={s.subject} value={s.subject}>
                      {s.subject}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          {notesError ? (
            <div className="rd-saved-notes-error" role="alert">
              <p className="ui-small rd-saved-notes-error__text">{notesError}</p>
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={notesLoading}
                onClick={() => {
                  setNotesError(null);
                  setNotesLoading(true);
                  setNotesLoadedScope(null);
                  setNotesRetryCount((c) => c + 1);
                }}
              >
                Retry
              </Button>
            </div>
          ) : null}

          {notesLoading && notesItems.length === 0 ? (
            <p className="rd-meta rd-bank-empty">
              {notesDebouncedQuery ? 'Searching personal notes…' : 'Loading personal notes…'}
            </p>
          ) : notesError && notesItems.length === 0 ? null : notesItems.length === 0 ? (
            <div className="rd-bank-empty">
              <p className="rd-meta">
                {notesDebouncedQuery
                  ? `No personal notes match “${notesDebouncedQuery}”.`
                  : notesSubject
                    ? `No personal notes in ${notesSubject}.`
                    : 'No personal notes found.'}
              </p>
              {notesDebouncedQuery || notesSubject ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setNotesQuery('');
                    setNotesDebouncedQuery('');
                    setNotesSubject('');
                    setNotesLoadedScope(null);
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="rd-saved-list" aria-label="Personal notes">
              {notesItems.map((item) => {
                const isEditing = editingNoteId === item.itemId;
                const updatedLabel = formatNoteUpdated(item.updatedAt, nowMs);
                return (
                  <li key={item.itemId} className="rd-saved-row">
                    <div className="rd-saved-row__head">
                      <div className="rd-saved-row__meta">
                        {item.subject ? <span className="rd-pill">{item.subject}</span> : null}
                        <span className="rd-saved-row__concept">{item.title}</span>
                      </div>
                      <div className="rd-saved-row__actions">
                        {updatedLabel ? (
                          <span className="rd-note-row__updated ui-num">{updatedLabel}</span>
                        ) : null}
                        <button
                          ref={(el) => {
                            if (el) notesEditBtnRefs.current.set(item.itemId, el);
                            else notesEditBtnRefs.current.delete(item.itemId);
                          }}
                          type="button"
                          className="rd-saved-note-toggle"
                          aria-expanded={isEditing}
                          aria-label={`Edit note for ${item.title}`}
                          onClick={() => {
                            setEditingNoteId(isEditing ? null : item.itemId);
                            setNoteErrorByItemId((prev) => ({...prev, [item.itemId]: null}));
                          }}
                        >
                          Edit note
                        </button>
                      </div>
                    </div>
                    <p className="rd-saved-row__stem">{formatStemPreview(item.stem)}</p>
                    {isEditing ? (
                      <QuestionNoteEditor
                        note={item.note}
                        busy={noteBusyId === item.itemId}
                        error={noteErrorByItemId[item.itemId] ?? null}
                        itemLabel={item.title}
                        onSave={(text) => handleSaveNote(item.itemId, text)}
                        onClose={() => setEditingNoteId(null)}
                      />
                    ) : (
                      <QuestionNotePreview note={item.note} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {notesHasMore && notesNextCursor ? (
            <div className="rd-saved-more">
              <Button
                variant="secondary"
                disabled={notesLoadingMore}
                onClick={() => void loadMoreNotes()}
              >
                {notesLoadingMore ? 'Loading more…' : `Load more (${n(Math.max(0, notesTotalMatching - notesItems.length))} left)`}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
