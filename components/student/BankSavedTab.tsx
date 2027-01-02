'use client';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Plus} from 'lucide-react';
import {Button, LinkButton} from '../ui/Button';
import {Chip, Tag} from '../ui/Chip';
import {EmptyState} from '../ui/EmptyState';
import {useAnnouncer} from '../ui/LiveRegion';
import type {BankSubject, PagedQuizItem} from '../../lib/traps';
import {PAGE_FETCH_SIZE, parseCursor} from '../../lib/paged-run';
import {
  UNTAGGED_TAG_KEY,
  formatSavedPracticeLabel,
  isPresetBookmarkTagKey,
  resolveBookmarkTagLabel,
  type BookmarkTag,
  type BookmarkTagSummary,
} from '../../lib/bookmark-tags';
import {formatStemPreview, type BankTab} from '../../lib/bank-tabs';
import type {BankHubActions} from './BankHub';
import {useStudentActions} from './actions-context';
import {BookmarkTagBar} from './BookmarkTagBar';
import {ManageTagsSheet} from './ManageTagsSheet';
import {QuestionNoteEditor, QuestionNotePreview} from './QuestionNoteEditor';

const n = (x: number) => x.toLocaleString('en-IN');

export function BankSavedTab({
  subjects,
  savedCount,
  notesCount,
  savedSeed,
  tagSummary,
  tagSummarySubject,
  onTagSummaryChange: setTagSummary,
  onTagSummarySubjectChange,
  preview,
  act,
  onSelectTab,
  onSavedCountChange,
  onNotesCountDelta,
}: {
  subjects: BankSubject[];
  savedCount: number;
  notesCount: number;
  savedSeed: string;
  tagSummary: BookmarkTagSummary;
  tagSummarySubject?: string | null;
  onTagSummaryChange: (updater: BookmarkTagSummary | ((prev: BookmarkTagSummary) => BookmarkTagSummary)) => void;
  onTagSummarySubjectChange?: (subject: string | null) => void;
  preview: boolean;
  act: BankHubActions;
  onSelectTab: (next: BankTab) => void;
  onSavedCountChange: (updater: number | ((prev: number) => number)) => void;
  onNotesCountDelta: (delta: number) => void;
}) {
  const {actions: ctxActions} = useStudentActions();
  const savedBankPageAction = act.savedBankPageAction ?? ctxActions.savedBankPageAction;
  const listBookmarkTagsAction = act.listBookmarkTagsAction ?? ctxActions.listBookmarkTagsAction;
  const createBookmarkTagAction = act.createBookmarkTagAction ?? ctxActions.createBookmarkTagAction;
  const renameBookmarkTagAction = act.renameBookmarkTagAction ?? ctxActions.renameBookmarkTagAction;
  const deleteBookmarkTagAction = act.deleteBookmarkTagAction ?? ctxActions.deleteBookmarkTagAction;
  const toggleSavedItemTagAction = act.toggleSavedItemTagAction ?? ctxActions.toggleSavedItemTagAction;
  const {announceAssertive, announcePolite} = useAnnouncer();

  const [savedSubject, setSavedSubject] = useState<string>('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [itemTagsByItemId, setItemTagsByItemId] = useState<Record<string, string[]>>({});
  const [editingTagsItemId, setEditingTagsItemId] = useState<string | null>(null);
  const [tagBusyByItemKey, setTagBusyByItemKey] = useState<Record<string, Record<string, boolean>>>({});
  const [tagErrorByItemId, setTagErrorByItemId] = useState<Record<string, string | null>>({});
  const [manageTagsOpen, setManageTagsOpen] = useState(false);
  const [savedItems, setSavedItems] = useState<PagedQuizItem[]>([]);
  const [savedTotalMatching, setSavedTotalMatching] = useState<number | null>(null);
  const [savedNextCursor, setSavedNextCursor] = useState<string | null>(null);
  const [savedHasMore, setSavedHasMore] = useState(false);
  const [savedLoadedScope, setSavedLoadedScope] = useState<string | null>(null);
  const [savedLoading, setSavedLoading] = useState(() => savedCount > 0);
  const [savedLoadingMore, setSavedLoadingMore] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [savedRetryCount, setSavedRetryCount] = useState(0);
  const [unsavingIds, setUnsavingIds] = useState<Record<string, boolean>>({});
  const [notesByItemId, setNotesByItemId] = useState<Record<string, string | null>>({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteBusyId, setNoteBusyId] = useState<string | null>(null);
  const [noteErrorByItemId, setNoteErrorByItemId] = useState<Record<string, string | null>>({});
  const fetchedNoteIdsRef = useRef<Set<string>>(new Set());
  const [savedNotesLoading, setSavedNotesLoading] = useState(false);
  const [savedNotesError, setSavedNotesError] = useState<string | null>(null);
  const [savedNotesRetryCount, setSavedNotesRetryCount] = useState(0);
  const savedRequestRef = useRef(0);
  const savedItemsRef = useRef<PagedQuizItem[]>(savedItems);
  savedItemsRef.current = savedItems;
  const savedPanelRef = useRef<HTMLElement | null>(null);
  const savedItemBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingSavedFocusRef = useRef<{type: 'item'; itemId: string} | {type: 'empty'} | null>(null);

  const tagSummarySubjectRef = useRef<string | null>(tagSummarySubject ?? null);
  if (tagSummarySubject !== undefined) {
    tagSummarySubjectRef.current = tagSummarySubject;
  }

  const savedScopeKey = useMemo(
    () => `${savedSubject}|${[...selectedTags].sort().join(',')}`,
    [savedSubject, selectedTags],
  );

  const updateTagSummaryForSubject = useCallback(
    (next: BookmarkTagSummary, subject: string) => {
      tagSummarySubjectRef.current = subject;
      setTagSummary(next);
      onTagSummarySubjectChange?.(subject);
    },
    [setTagSummary, onTagSummarySubjectChange],
  );

  const refreshTagSummary = useCallback(async () => {
    const subjectArg = savedSubject ? [savedSubject] : null;
    try {
      const res = await listBookmarkTagsAction(subjectArg, 'any');
      if (res.ok && res.data) {
        updateTagSummaryForSubject(res.data, savedSubject);
      }
    } catch {
      // Tag counts are secondary metadata; ignore transient network rejections.
    }
  }, [listBookmarkTagsAction, savedSubject, updateTagSummaryForSubject]);

  // Lazy-load the first page of saved items, their tags, notes, and (when needed) tag counts in one action.
  useEffect(() => {
    if (savedCount === 0) {
      setSavedItems([]);
      setSavedTotalMatching(0);
      setSavedNextCursor(null);
      setSavedHasMore(false);
      setSavedLoadedScope(savedScopeKey);
      return;
    }
    if (savedLoadedScope === savedScopeKey) return;

    const reqId = ++savedRequestRef.current;
    setSavedLoading(true);
    setSavedError(null);
    announcePolite('Loading saved questions…');
    const subjectArg = savedSubject ? [savedSubject] : null;
    const tagsArg = selectedTags.length > 0 ? selectedTags : null;
    const includeTagSummary = tagSummarySubjectRef.current !== savedSubject;

    void savedBankPageAction({
      subjects: subjectArg,
      savedTags: tagsArg,
      seed: savedSeed,
      limit: PAGE_FETCH_SIZE,
      includeTagSummary,
    }).then((res) => {
      if (reqId !== savedRequestRef.current) return;
      setSavedLoading(false);
      if (!res.ok) {
        setSavedError(res.message);
        announceAssertive(res.message);
        return;
      }
      const {page, itemTags, notes, tagSummary: nextTagSummary} = res.data;
      if (Object.keys(itemTags).length > 0) {
        setItemTagsByItemId((prev) => ({...prev, ...itemTags}));
      }
      if (notes !== null) {
        const nextNotes: Record<string, string | null> = {};
        for (const item of page.items) {
          nextNotes[item.itemId] = notes[item.itemId]?.note ?? null;
          fetchedNoteIdsRef.current.add(item.itemId);
        }
        setNotesByItemId((prev) => ({...nextNotes, ...prev}));
        setSavedNotesError(null);
      }
      if (nextTagSummary) {
        updateTagSummaryForSubject(nextTagSummary, savedSubject);
      }
      setSavedItems(page.items);
      setSavedTotalMatching(page.remainingFromPosition);
      setSavedNextCursor(page.nextCursor);
      setSavedHasMore(page.hasMore);
      setSavedLoadedScope(savedScopeKey);
      if (!savedSubject && selectedTags.length === 0) {
        onSavedCountChange(page.remainingFromPosition);
      }
      if (page.items.length === 0) {
        announcePolite(
          selectedTags.length > 0
            ? 'No saved questions match the selected tags.'
            : savedSubject
              ? `No saved questions in ${savedSubject}.`
              : 'No saved questions found.',
        );
      } else {
        announcePolite(
          `Loaded ${page.items.length} saved ${page.items.length === 1 ? 'question' : 'questions'}.`,
        );
      }
    }).catch(() => {
      if (reqId !== savedRequestRef.current) return;
      const msg = 'Could not load saved questions. Try again.';
      setSavedLoading(false);
      setSavedError(msg);
      announceAssertive(msg);
    });
  }, [savedSubject, selectedTags, savedScopeKey, savedLoadedScope, savedCount, savedSeed, savedRetryCount, savedBankPageAction, updateTagSummaryForSubject, announcePolite, announceAssertive, onSavedCountChange]);

  useEffect(() => {
    const target = pendingSavedFocusRef.current;
    if (!target) return;
    pendingSavedFocusRef.current = null;
    if (target.type === 'item') {
      const btn = savedItemBtnRefs.current.get(target.itemId);
      if (btn) {
        btn.focus();
        return;
      }
    }
    const fallback = savedPanelRef.current?.querySelector<HTMLElement>(
      '.ui-empty__action button, .ui-empty__action a, .rd-bank-empty button, .rd-saved-more button, .rd-saved-toolbar a, .rd-saved-toolbar button:not(:disabled)',
    );
    fallback?.focus();
  }, [savedItems, savedCount, savedSubject, savedHasMore]);

  // Load personal notes for the currently visible Saved page items (bounded batch, or on retry).
  // An id counts as fetched only once its note has arrived; until then the row cannot be edited,
  // so an existing note is never shown as missing and then overwritten.
  useEffect(() => {
    if (savedItems.length === 0) return;
    const missingIds = savedItems
      .map((item) => item.itemId)
      .filter((id) => !fetchedNoteIdsRef.current.has(id));
    if (missingIds.length === 0) return;
    const fetchNotes = act.getQuestionNotesAction ?? ctxActions.getQuestionNotesAction;
    let alive = true;
    const fail = (message?: string) => {
      const msg = message || 'Could not load personal notes. Try again.';
      setSavedNotesError(msg);
      announceAssertive(msg);
    };
    setSavedNotesLoading(true);
    setSavedNotesError(null);
    void fetchNotes(missingIds)
      .then((res) => {
        if (!alive) return;
        setSavedNotesLoading(false);
        if (!res.ok) {
          fail(res.message);
          return;
        }
        const next: Record<string, string | null> = {};
        for (const id of missingIds) {
          next[id] = res.data[id]?.note ?? null;
          fetchedNoteIdsRef.current.add(id);
        }
        setNotesByItemId((prev) => ({...next, ...prev}));
      })
      .catch(() => {
        if (!alive) return;
        setSavedNotesLoading(false);
        fail();
      });
    return () => {
      alive = false;
    };
  }, [savedItems, savedNotesRetryCount, act, ctxActions, announceAssertive]);

  async function loadMoreSaved() {
    if (!savedHasMore || !savedNextCursor || savedLoadingMore) return;
    const cursor = parseCursor(savedNextCursor);
    if (!cursor) return;

    const reqId = ++savedRequestRef.current;
    setSavedLoadingMore(true);
    setSavedError(null);
    announcePolite('Loading more saved questions…');
    const subjectArg = savedSubject ? [savedSubject] : null;
    const tagsArg = selectedTags.length > 0 ? selectedTags : null;

    try {
      const res = await savedBankPageAction({
        subjects: subjectArg,
        savedTags: tagsArg,
        seed: savedSeed,
        afterHash: cursor.hash,
        afterId: cursor.id,
        limit: PAGE_FETCH_SIZE,
        includeTagSummary: false,
      });

      if (reqId !== savedRequestRef.current) return;
      if (!res.ok) {
        setSavedError(res.message);
        announceAssertive(res.message);
        return;
      }

      const {page, itemTags, notes} = res.data;
      if (Object.keys(itemTags).length > 0) {
        setItemTagsByItemId((prev) => ({...prev, ...itemTags}));
      }
      if (notes !== null) {
        const nextNotes: Record<string, string | null> = {};
        for (const item of page.items) {
          nextNotes[item.itemId] = notes[item.itemId]?.note ?? null;
          fetchedNoteIdsRef.current.add(item.itemId);
        }
        setNotesByItemId((prev) => ({...nextNotes, ...prev}));
        setSavedNotesError(null);
      }
      const seen = new Set(savedItemsRef.current.map((item) => item.itemId));
      const addedCount = page.items.filter((item) => !seen.has(item.itemId)).length;
      setSavedItems((prev) => {
        const prevSeen = new Set(prev.map((item) => item.itemId));
        const added = page.items.filter((item) => !prevSeen.has(item.itemId));
        return [...prev, ...added];
      });
      setSavedNextCursor(page.nextCursor);
      setSavedHasMore(page.hasMore);
      announcePolite(
        addedCount > 0
          ? `Loaded ${addedCount} more saved ${addedCount === 1 ? 'question' : 'questions'}.`
          : 'No more saved questions to load.',
      );
    } catch {
      if (reqId !== savedRequestRef.current) return;
      const msg = 'Could not load more saved questions. Try again.';
      setSavedError(msg);
      announceAssertive(msg);
    } finally {
      if (reqId === savedRequestRef.current) {
        setSavedLoadingMore(false);
      }
    }
  }

  async function handleUnsave(itemId: string) {
    if (unsavingIds[itemId]) return;
    setUnsavingIds((prev) => ({...prev, [itemId]: true}));
    setSavedError(null);

    try {
      const res = await act.toggleSavedItemAction(itemId);

      if (!res.ok) {
        setSavedError(res.message);
        announceAssertive(res.message);
        return;
      }
      if (!res.data.saved) {
        const current = savedItemsRef.current;
        const idx = current.findIndex((item) => item.itemId === itemId);
        const removedItem = idx >= 0 ? current[idx] : null;
        const remaining = current.filter((item) => item.itemId !== itemId);
        if (remaining.length > 0) {
          const nextFocusItem = remaining[idx] ?? remaining[remaining.length - 1];
          pendingSavedFocusRef.current = {type: 'item', itemId: nextFocusItem.itemId};
        } else {
          pendingSavedFocusRef.current = {type: 'empty'};
        }
        setSavedItems((prev) => prev.filter((item) => item.itemId !== itemId));
        onSavedCountChange((prev) => Math.max(0, prev - 1));
        setSavedTotalMatching((prev) => (prev !== null ? Math.max(0, prev - 1) : prev));
        setItemTagsByItemId((prev) => {
          const next = {...prev};
          delete next[itemId];
          return next;
        });
        if (editingTagsItemId === itemId) setEditingTagsItemId(null);
        void refreshTagSummary();
        announcePolite(
          removedItem
            ? `Removed ${removedItem.title} from saved questions.`
            : 'Removed question from saved questions.',
        );
      }
    } catch {
      const msg = 'Could not remove saved question. Try again.';
      setSavedError(msg);
      announceAssertive(msg);
    } finally {
      setUnsavingIds((prev) => {
        const next = {...prev};
        delete next[itemId];
        return next;
      });
    }
  }

  function toggleTagFilter(tagKey: string) {
    setSelectedTags((prev) =>
      prev.includes(tagKey) ? prev.filter((k) => k !== tagKey) : [...prev, tagKey],
    );
    setSavedLoadedScope(null);
  }

  function clearTagFilters() {
    if (selectedTags.length === 0) return;
    setSelectedTags([]);
    setSavedLoadedScope(null);
  }

  async function handleToggleItemTag(itemId: string, tagKey: string): Promise<boolean> {
    if (tagBusyByItemKey[itemId]?.[tagKey]) return false;
    setTagErrorByItemId((prev) => ({...prev, [itemId]: null}));
    setTagBusyByItemKey((prev) => ({...prev, [itemId]: {...(prev[itemId] ?? {}), [tagKey]: true}}));
    try {
      const res = await toggleSavedItemTagAction(itemId, tagKey);
      if (!res.ok) {
        setTagErrorByItemId((prev) => ({...prev, [itemId]: res.message}));
        return false;
      }
      setItemTagsByItemId((prev) => ({...prev, [itemId]: res.data.tags}));
      void refreshTagSummary();
      if (selectedTags.length > 0) {
        setSavedLoadedScope(null);
      }
      return true;
    } finally {
      setTagBusyByItemKey((prev) => ({...prev, [itemId]: {...(prev[itemId] ?? {}), [tagKey]: false}}));
    }
  }

  async function handleCreateTagForItem(
    itemId: string,
    label: string,
  ): Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}> {
    setTagErrorByItemId((prev) => ({...prev, [itemId]: null}));
    const created = await createBookmarkTagAction(label);
    if (!created.ok) return {ok: false, message: created.message};
    const attached = await toggleSavedItemTagAction(itemId, created.data.key);
    if (attached.ok) {
      setItemTagsByItemId((prev) => ({...prev, [itemId]: attached.data.tags}));
      if (selectedTags.length > 0) {
        setSavedLoadedScope(null);
      }
    } else {
      setTagErrorByItemId((prev) => ({...prev, [itemId]: attached.message}));
    }
    void refreshTagSummary();
    return {ok: true, tag: created.data};
  }

  async function handleCreateTag(
    label: string,
  ): Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}> {
    const res = await createBookmarkTagAction(label);
    if (!res.ok) return {ok: false, message: res.message};
    void refreshTagSummary();
    return {ok: true, tag: res.data};
  }

  async function handleRenameTag(
    tagId: string,
    label: string,
  ): Promise<{ok: true; tag: BookmarkTag} | {ok: false; message: string}> {
    const res = await renameBookmarkTagAction(tagId, label);
    if (!res.ok) return {ok: false, message: res.message};
    setTagSummary((prev) => ({
      ...prev,
      tags: prev.tags.map((t) => (t.key === tagId ? {...t, label: res.data.label} : t)),
    }));
    void refreshTagSummary();
    return {ok: true, tag: res.data};
  }

  async function handleDeleteTag(tagId: string): Promise<{ok: true} | {ok: false; message: string}> {
    const res = await deleteBookmarkTagAction(tagId);
    if (!res.ok) return {ok: false, message: res.message};
    setTagSummary((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t.key !== tagId),
      customCount: Math.max(0, prev.customCount - 1),
    }));
    setItemTagsByItemId((prev) => {
      const next: Record<string, string[]> = {};
      for (const [id, keys] of Object.entries(prev)) {
        next[id] = keys.filter((k) => k !== tagId);
      }
      return next;
    });
    if (selectedTags.includes(tagId)) {
      setSelectedTags((prev) => prev.filter((k) => k !== tagId));
      setSavedLoadedScope(null);
    }
    void refreshTagSummary();
    return {ok: true};
  }

  async function handleSaveNote(itemId: string, text: string): Promise<boolean> {
    if (noteBusyId === itemId) return false;
    const trimmed = text.trim();
    const hadNote = Boolean(notesByItemId[itemId]?.trim());
    setNoteErrorByItemId((prev) => ({...prev, [itemId]: null}));

    let savedNote: string | null = trimmed || null;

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
      } finally {
        setNoteBusyId(null);
      }
    }

    setNotesByItemId((prev) => ({...prev, [itemId]: savedNote}));
    fetchedNoteIdsRef.current.add(itemId);

    if (!hadNote && savedNote) {
      onNotesCountDelta(1);
    } else if (hadNote && !savedNote) {
      onNotesCountDelta(-1);
    }

    return true;
  }

  const savedPracticeHref = useMemo(() => {
    const base = '/bank/practice?custom=1&sources=saved';
    const extras: string[] = [];
    if (savedSubject) extras.push(`subjects=${encodeURIComponent(savedSubject)}`);
    if (selectedTags.length > 0) extras.push(`tags=${encodeURIComponent(selectedTags.join(','))}`);
    return extras.length > 0 ? `${base}&${extras.join('&')}` : base;
  }, [savedSubject, selectedTags]);

  const savedScopePending = savedCount > 0 && (savedLoading || savedLoadedScope !== savedScopeKey);

  const activeScopedSavedCount = savedScopePending
    ? null
    : savedTotalMatching !== null
      ? savedTotalMatching
      : savedSubject
        ? tagSummary.totalSaved
        : savedCount;

  const savedPracticeLabel = useMemo(
    () =>
      formatSavedPracticeLabel({
        selectedTags,
        tags: tagSummary.tags,
        subject: savedSubject,
        count: activeScopedSavedCount,
      }),
    [activeScopedSavedCount, savedSubject, selectedTags, tagSummary.tags],
  );

  const savedPracticeDisabled =
    savedScopePending || activeScopedSavedCount === null || activeScopedSavedCount === 0 || Boolean(savedError);

  return (
    <section
      ref={savedPanelRef}
      id="bank-panel-saved"
      role="tabpanel"
      aria-labelledby="bank-tab-saved"
      className="rd-bank-panel"
    >
      {savedCount === 0 ? (
        <div className="student-stack rd-bank-empty">
          <EmptyState
            title="No saved questions yet."
            body="Bookmark any question while practising to collect tricky stems here for quick revision before your exam."
            action={
              <Button variant="secondary" onClick={() => onSelectTab('subjects')}>
                Browse subjects
              </Button>
            }
          />
        </div>
      ) : (
        <div className="rd-saved-wrap">
          <div className="rd-saved-toolbar">
            {savedPracticeDisabled ? (
              <Button variant="primary" size="md" className="ui-num" disabled>
                {savedPracticeLabel}
              </Button>
            ) : (
              <LinkButton href={savedPracticeHref} variant="primary" size="md" className="ui-num">
                {savedPracticeLabel}
              </LinkButton>
            )}
            <div className="rd-saved-toolbar__filters">
              {notesCount > 0 ? (
                <Button variant="ghost" size="md" onClick={() => onSelectTab('notes')}>
                  View all notes <span className="ui-num">({n(notesCount)})</span>
                </Button>
              ) : null}
              {subjects.length > 1 ? (
                <label className="rd-saved-filter">
                  <span className="sr-only">Filter saved questions by subject</span>
                  <select
                    className="ui-input rd-saved-filter__select"
                    value={savedSubject}
                    onChange={(e) => {
                      setSavedSubject(e.target.value);
                      setSavedLoadedScope(null);
                    }}
                    aria-label="Filter saved questions by subject"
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
          </div>

          <div className="rd-saved-tags-strip" role="group" aria-label="Filter saved questions by revision label or tag">
            <Chip
              size="compact"
              showCheck={false}
              selected={selectedTags.length === 0}
              count={`(${n(savedSubject ? tagSummary.totalSaved : savedCount)})`}
              onClick={clearTagFilters}
            >
              All saved
            </Chip>
            {tagSummary.tags.map((tag) => {
              const active = selectedTags.includes(tag.key);
              return (
                <Chip
                  key={tag.key}
                  size="compact"
                  showCheck={false}
                  selected={active}
                  count={`(${n(tag.count)})`}
                  onClick={() => toggleTagFilter(tag.key)}
                >
                  {tag.label}
                </Chip>
              );
            })}
            {tagSummary.untaggedCount > 0 || selectedTags.includes(UNTAGGED_TAG_KEY) ? (
              <Chip
                size="compact"
                showCheck={false}
                selected={selectedTags.includes(UNTAGGED_TAG_KEY)}
                count={`(${n(tagSummary.untaggedCount)})`}
                onClick={() => toggleTagFilter(UNTAGGED_TAG_KEY)}
              >
                Untagged
              </Chip>
            ) : null}
            <Chip
              size="compact"
              selected={false}
              showCheck={false}
              aria-pressed={undefined}
              className="rd-saved-manage-btn"
              onClick={() => setManageTagsOpen(true)}
            >
              <span className="rd-chip-action">
                <Plus size={14} aria-hidden="true" focusable="false" />
                <span>Manage tags</span>
              </span>
            </Chip>
          </div>

          {savedError ? (
            <div className="rd-saved-notes-error" role="alert">
              <p className="ui-small rd-saved-notes-error__text">{savedError}</p>
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={savedLoading}
                onClick={() => {
                  setSavedError(null);
                  setSavedLoading(true);
                  setSavedLoadedScope(null);
                  setSavedRetryCount((c) => c + 1);
                }}
              >
                Retry
              </Button>
            </div>
          ) : null}

          {savedNotesError ? (
            <div className="rd-saved-notes-error" role="alert">
              <p className="ui-small rd-saved-notes-error__text">{savedNotesError}</p>
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={savedNotesLoading}
                onClick={() => setSavedNotesRetryCount((c) => c + 1)}
              >
                Retry notes
              </Button>
            </div>
          ) : null}

          {savedLoading && savedItems.length === 0 ? (
            <p className="rd-meta rd-bank-empty">Loading saved questions…</p>
          ) : savedError && savedItems.length === 0 ? null : savedItems.length === 0 ? (
            <div className="rd-bank-empty">
              <p className="rd-meta">
                {selectedTags.length > 0
                  ? 'No saved questions match the selected tags.'
                  : savedSubject
                    ? `No saved questions in ${savedSubject}.`
                    : savedHasMore
                      ? 'All items on this page were removed.'
                      : 'No saved questions found.'}
              </p>
              {selectedTags.length > 0 ? (
                <Button variant="ghost" onClick={clearTagFilters}>
                  Clear tag filters
                </Button>
              ) : savedSubject ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSavedSubject('');
                    setSavedLoadedScope(null);
                  }}
                >
                  Show all subjects
                </Button>
              ) : null}
            </div>
          ) : (
            <ul className="rd-saved-list" aria-label="Saved questions">
              {savedItems.map((item) => {
                const busy = Boolean(unsavingIds[item.itemId]);
                const noteText = notesByItemId[item.itemId] ?? null;
                const isEditing = editingNoteId === item.itemId;
                const noteKnown = item.itemId in notesByItemId;
                const trimmedTitle = (item.title ?? '').trim();
                const tagAriaLabel = trimmedTitle ? `Tag ${trimmedTitle}` : 'Tag';
                return (
                  <li key={item.itemId} className="rd-saved-row">
                    <div className="rd-saved-row__head">
                      <div className="rd-saved-row__meta">
                        {item.subject ? <span className="rd-pill">{item.subject}</span> : null}
                        <span className="rd-saved-row__concept">{item.title}</span>
                      </div>
                      <div className="rd-saved-row__actions">
                        <button
                          type="button"
                          className="rd-saved-note-toggle"
                          aria-expanded={isEditing}
                          aria-label={`${noteText ? 'Edit note' : 'Add note'} for ${item.title}`}
                          disabled={!noteKnown}
                          onClick={() => {
                            setEditingNoteId(isEditing ? null : item.itemId);
                            setNoteErrorByItemId((prev) => ({...prev, [item.itemId]: null}));
                          }}
                        >
                          {noteText ? 'Edit note' : 'Add note'}
                        </button>
                        <Button
                          ref={(el) => {
                            if (el) savedItemBtnRefs.current.set(item.itemId, el);
                            else savedItemBtnRefs.current.delete(item.itemId);
                          }}
                          variant="danger-ghost"
                          size="md"
                          loading={busy}
                          className="rd-saved-row__unsave"
                          onClick={() => void handleUnsave(item.itemId)}
                          aria-label={`Unsave ${item.title}`}
                        >
                          {busy ? 'Removing…' : 'Unsave'}
                        </Button>
                      </div>
                    </div>
                    <p className="rd-saved-row__stem">{formatStemPreview(item.stem)}</p>
                    <div className="rd-saved-row__tags">
                      {(itemTagsByItemId[item.itemId] ?? []).map((tagKey) => (
                        <Tag
                          key={tagKey}
                          className={
                            isPresetBookmarkTagKey(tagKey)
                              ? 'rd-saved-tag-pill rd-saved-tag-pill--preset'
                              : 'rd-saved-tag-pill'
                          }
                        >
                          {resolveBookmarkTagLabel(tagKey, tagSummary.tags)}
                        </Tag>
                      ))}
                      <Chip
                        size="compact"
                        selected={editingTagsItemId === item.itemId}
                        showCheck={false}
                        aria-pressed={undefined}
                        aria-expanded={editingTagsItemId === item.itemId}
                        aria-label={tagAriaLabel}
                        className="rd-saved-tag-add"
                        onClick={() => {
                          setEditingTagsItemId((prev) => (prev === item.itemId ? null : item.itemId));
                          setTagErrorByItemId((prev) => ({...prev, [item.itemId]: null}));
                        }}
                      >
                        <span className="rd-chip-action">
                          <Plus size={14} aria-hidden="true" focusable="false" />
                          <span>Tag</span>
                        </span>
                      </Chip>
                    </div>
                    {editingTagsItemId === item.itemId ? (
                      <BookmarkTagBar
                        compact
                        assignedTags={itemTagsByItemId[item.itemId] ?? []}
                        availableTags={tagSummary.tags}
                        busyTags={tagBusyByItemKey[item.itemId]}
                        error={tagErrorByItemId[item.itemId] ?? null}
                        onToggleTag={(tagKey) => handleToggleItemTag(item.itemId, tagKey)}
                        onCreateTag={(label) => handleCreateTagForItem(item.itemId, label)}
                        onClose={() => setEditingTagsItemId(null)}
                      />
                    ) : null}
                    {isEditing ? (
                      <QuestionNoteEditor
                        note={noteText}
                        busy={noteBusyId === item.itemId}
                        error={noteErrorByItemId[item.itemId] ?? null}
                        itemLabel={item.title}
                        onSave={(text) => handleSaveNote(item.itemId, text)}
                        onClose={() => setEditingNoteId(null)}
                      />
                    ) : noteText ? (
                      <QuestionNotePreview
                        note={noteText}
                        itemLabel={item.title}
                        onEdit={() => setEditingNoteId(item.itemId)}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {savedHasMore && savedNextCursor ? (
            <div className="rd-saved-more">
              <Button
                variant="secondary"
                disabled={savedLoadingMore}
                onClick={() => void loadMoreSaved()}
              >
                {savedLoadingMore ? 'Loading more…' : 'Load more'}
              </Button>
            </div>
          ) : null}

          <ManageTagsSheet
            open={manageTagsOpen}
            onClose={() => setManageTagsOpen(false)}
            tags={tagSummary.tags}
            maxCustomTags={tagSummary.maxCustomTags}
            onCreateTag={handleCreateTag}
            onRenameTag={handleRenameTag}
            onDeleteTag={handleDeleteTag}
          />
        </div>
      )}
    </section>
  );
}
