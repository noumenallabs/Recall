"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button, LinkButton } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { EmptyState } from "../ui/EmptyState";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { useAnnouncer } from "../ui/LiveRegion";
import type {
  BankSourceCounts,
  BankSubject,
  ContrastCard,
  CustomRun,
  MockProfileId,
  PagedQuizItem,
  QuestionNoteCursor,
  QuestionNoteListItem,
} from "../../lib/traps";
import {
  PAGE_FETCH_SIZE,
  parseCursor,
  type SetSize,
} from "../../lib/paged-run";
import { formatRelativeTime } from "../../lib/custom-runs";
import {
  MAX_CUSTOM_BOOKMARK_TAGS,
  PRESET_BOOKMARK_TAGS,
  UNTAGGED_TAG_KEY,
  formatSavedPracticeLabel,
  isPresetBookmarkTagKey,
  resolveBookmarkTagLabel,
  type BookmarkTag,
  type BookmarkTagSummary,
} from "../../lib/bookmark-tags";
import {
  contrastSubjects,
  filterContrastCards,
  formatStemPreview,
  parseBankTab,
  type BankTab,
} from "../../lib/bank-tabs";
import type { StudentActions } from "./actions";
import { useStudentActions } from "./actions-context";
import { BankFilterList, type BankChipFilter } from "./BankFilterList";
import { BookmarkTagBar } from "./BookmarkTagBar";
import { ManageTagsSheet } from "./ManageTagsSheet";
import { RecentCustomSets } from "./RecentCustomSets";
import { QuestionNoteEditor, QuestionNotePreview } from "./QuestionNoteEditor";
import { ReviewProvenance } from "./ReviewProvenance";
import { SetBuilder } from "./SetBuilder";

const n = (x: number) => x.toLocaleString("en-IN");

function formatNoteUpdated(iso: string, nowMs?: number): string {
  const rel = formatRelativeTime(iso, nowMs);
  if (!rel) return "";
  if (rel === "Yesterday") return "Updated yesterday";
  return `Updated ${rel}`;
}

const EMPTY_TAG_SUMMARY: BookmarkTagSummary = {
  tags: PRESET_BOOKMARK_TAGS.map((p) => ({
    key: p.key,
    label: p.label,
    isPreset: true,
    count: 0,
  })),
  totalSaved: 0,
  untaggedCount: 0,
  customCount: 0,
  maxCustomTags: MAX_CUSTOM_BOOKMARK_TAGS,
};

export type BankHubActions = Pick<
  StudentActions,
  | "bankPageAction"
  | "toggleSavedItemAction"
  | "createCustomRunAction"
  | "dismissCustomRunAction"
> &
  Partial<
    Pick<
      StudentActions,
      | "getQuestionNotesAction"
      | "saveQuestionNoteAction"
      | "searchBankQuestionsAction"
      | "searchQuestionNotesAction"
      | "listBookmarkTagsAction"
      | "getSavedItemTagsAction"
      | "createBookmarkTagAction"
      | "renameBookmarkTagAction"
      | "deleteBookmarkTagAction"
      | "toggleSavedItemTagAction"
    >
  >;

export function BankHub({
  subjects,
  total,
  poolCounts,
  savedSize,
  contrasts,
  recentRuns = [],
  nowMs,
  initialFilter = "all",
  initialTab = "subjects",
  savedSeed,
  defaultProfile = "neet-pg",
  preview = false,
  actions,
}: {
  subjects: BankSubject[];
  total: number;
  poolCounts: BankSourceCounts | null;
  savedSize: SetSize;
  contrasts: ContrastCard[];
  recentRuns?: CustomRun[];
  nowMs?: number;
  initialFilter?: BankChipFilter;
  initialTab?: BankTab;
  savedSeed: string;
  defaultProfile?: MockProfileId;
  preview?: boolean;
  actions?: BankHubActions;
}) {
  const { actions: ctxActions } = useStudentActions();
  const act: BankHubActions = actions ?? ctxActions;
  const listBookmarkTagsAction =
    act.listBookmarkTagsAction ?? ctxActions.listBookmarkTagsAction;
  const getSavedItemTagsAction =
    act.getSavedItemTagsAction ?? ctxActions.getSavedItemTagsAction;
  const createBookmarkTagAction =
    act.createBookmarkTagAction ?? ctxActions.createBookmarkTagAction;
  const renameBookmarkTagAction =
    act.renameBookmarkTagAction ?? ctxActions.renameBookmarkTagAction;
  const deleteBookmarkTagAction =
    act.deleteBookmarkTagAction ?? ctxActions.deleteBookmarkTagAction;
  const toggleSavedItemTagAction =
    act.toggleSavedItemTagAction ?? ctxActions.toggleSavedItemTagAction;
  const { announceAssertive, announcePolite } = useAnnouncer();
  const [tab, setTab] = useState<BankTab>(initialTab);
  const [savedCount, setSavedCount] = useState<number>(poolCounts?.saved ?? 0);
  const [notesCount, setNotesCount] = useState<number>(poolCounts?.noted ?? 0);

  // Saved tab state (loaded lazily in pages via bankPageAction)
  const [savedSubject, setSavedSubject] = useState<string>("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagSummary, setTagSummary] =
    useState<BookmarkTagSummary>(EMPTY_TAG_SUMMARY);
  const [itemTagsByItemId, setItemTagsByItemId] = useState<
    Record<string, string[]>
  >({});
  const [editingTagsItemId, setEditingTagsItemId] = useState<string | null>(
    null,
  );
  const [tagBusyByItemKey, setTagBusyByItemKey] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [tagErrorByItemId, setTagErrorByItemId] = useState<
    Record<string, string | null>
  >({});
  const [manageTagsOpen, setManageTagsOpen] = useState(false);
  const [savedItems, setSavedItems] = useState<PagedQuizItem[]>([]);
  const [savedTotalMatching, setSavedTotalMatching] = useState<number | null>(
    null,
  );
  const [savedNextCursor, setSavedNextCursor] = useState<string | null>(null);
  const [savedHasMore, setSavedHasMore] = useState(false);
  const [savedLoadedScope, setSavedLoadedScope] = useState<string | null>(null);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedLoadingMore, setSavedLoadingMore] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [unsavingIds, setUnsavingIds] = useState<Record<string, boolean>>({});
  const [notesByItemId, setNotesByItemId] = useState<
    Record<string, string | null>
  >({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteBusyId, setNoteBusyId] = useState<string | null>(null);
  const [noteErrorByItemId, setNoteErrorByItemId] = useState<
    Record<string, string | null>
  >({});
  const fetchedNoteIdsRef = useRef<Set<string>>(new Set());
  const [savedNotesLoading, setSavedNotesLoading] = useState(false);
  const [savedNotesError, setSavedNotesError] = useState<string | null>(null);
  const [savedNotesRetryCount, setSavedNotesRetryCount] = useState(0);
  const savedRequestRef = useRef(0);
  const savedItemsRef = useRef<PagedQuizItem[]>(savedItems);
  savedItemsRef.current = savedItems;
  const savedPanelRef = useRef<HTMLElement | null>(null);
  const savedItemBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingSavedFocusRef = useRef<
    { type: "item"; itemId: string } | { type: "empty" } | null
  >(null);

  // Notes tab state (server-searched and cursor-paginated via searchQuestionNotesAction)
  const [notesSubject, setNotesSubject] = useState<string>("");
  const [notesQuery, setNotesQuery] = useState<string>("");
  const [notesDebouncedQuery, setNotesDebouncedQuery] = useState<string>("");
  const [notesItems, setNotesItems] = useState<QuestionNoteListItem[]>([]);
  const [notesTotalMatching, setNotesTotalMatching] = useState<number>(
    poolCounts?.noted ?? 0,
  );
  const [notesNextCursor, setNotesNextCursor] =
    useState<QuestionNoteCursor | null>(null);
  const [notesHasMore, setNotesHasMore] = useState(false);
  const [notesLoadedScope, setNotesLoadedScope] = useState<string | null>(null);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesLoadingMore, setNotesLoadingMore] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [notesRetryCount, setNotesRetryCount] = useState(0);
  const notesRequestRef = useRef(0);
  const notesItemsRef = useRef<QuestionNoteListItem[]>(notesItems);
  notesItemsRef.current = notesItems;
  const notesPanelRef = useRef<HTMLElement | null>(null);
  const notesEditBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingNotesFocusRef = useRef<
    { type: "item"; itemId: string } | { type: "empty" } | null
  >(null);

  const savedScopeKey = useMemo(
    () => `${savedSubject}|${[...selectedTags].sort().join(",")}`,
    [savedSubject, selectedTags],
  );

  const refreshTagSummary = useCallback(async () => {
    const subjectArg = savedSubject ? [savedSubject] : null;
    const res = await listBookmarkTagsAction(subjectArg, "any");
    if (res.ok && res.data) {
      setTagSummary(res.data);
    }
  }, [listBookmarkTagsAction, savedSubject]);

  // Contrast cards tab state
  const [contrastSubject, setContrastSubject] = useState<string | null>(null);
  const [contrastQuery, setContrastQuery] = useState("");
  const contrastHasInteractedRef = useRef(false);
  const contrastAnnounceModeRef = useRef<"immediate" | "debounced">(
    "debounced",
  );

  // Keep active tab synced with browser back/forward navigation.
  useEffect(() => {
    function onPopState() {
      const url = new URL(window.location.href);
      setTab(parseBankTab(url.searchParams.get("tab")));
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function selectTab(next: BankTab) {
    setTab(next);
    setEditingNoteId(null);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "subjects") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", next);
    }
    window.history.replaceState(null, "", url.toString());
  }

  // Load bookmark tag counts whenever the Saved tab is active or subject filter changes.
  useEffect(() => {
    if (tab !== "saved" || savedCount === 0) return;
    let alive = true;
    const subjectArg = savedSubject ? [savedSubject] : null;
    void listBookmarkTagsAction(subjectArg, "any").then((res) => {
      if (!alive || !res.ok || !res.data) return;
      setTagSummary(res.data);
    });
    return () => {
      alive = false;
    };
  }, [tab, savedSubject, savedCount, listBookmarkTagsAction]);

  // Lazy-load the first page of saved items when the Saved tab is active.
  useEffect(() => {
    if (tab !== "saved") return;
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
    announcePolite("Loading saved questions…");
    const subjectArg = savedSubject ? [savedSubject] : null;
    const tagsArg = selectedTags.length > 0 ? selectedTags : null;

    void act
      .bankPageAction({
        subjects: subjectArg,
        sources: ["saved"],
        savedTags: tagsArg,
        seed: savedSeed,
        limit: PAGE_FETCH_SIZE,
      })
      .then((res) => {
        if (reqId !== savedRequestRef.current) return;
        setSavedLoading(false);
        if (!res.ok) {
          setSavedError(res.message);
          return;
        }
        setSavedItems(res.data.items);
        setSavedTotalMatching(res.data.remainingFromPosition);
        setSavedNextCursor(res.data.nextCursor);
        setSavedHasMore(res.data.hasMore);
        setSavedLoadedScope(savedScopeKey);
        if (!savedSubject && selectedTags.length === 0) {
          setSavedCount(res.data.remainingFromPosition);
        }
        const ids = res.data.items.map((item) => item.itemId);
        if (ids.length > 0) {
          void getSavedItemTagsAction(ids).then((tagRes) => {
            if (reqId !== savedRequestRef.current || !tagRes.ok || !tagRes.data)
              return;
            setItemTagsByItemId((prev) => ({ ...prev, ...tagRes.data }));
          });
        }
        if (res.data.items.length === 0) {
          announcePolite(
            selectedTags.length > 0
              ? "No saved questions match the selected tags."
              : savedSubject
                ? `No saved questions in ${savedSubject}.`
                : "No saved questions found.",
          );
        } else {
          announcePolite(
            `Loaded ${res.data.items.length} saved ${res.data.items.length === 1 ? "question" : "questions"}.`,
          );
        }
      });
  }, [
    tab,
    savedSubject,
    selectedTags,
    savedScopeKey,
    savedLoadedScope,
    savedCount,
    savedSeed,
    act,
    getSavedItemTagsAction,
    announcePolite,
  ]);

  useEffect(() => {
    const target = pendingSavedFocusRef.current;
    if (!target) return;
    pendingSavedFocusRef.current = null;
    if (target.type === "item") {
      const btn = savedItemBtnRefs.current.get(target.itemId);
      if (btn) {
        btn.focus();
        return;
      }
    }
    const fallback = savedPanelRef.current?.querySelector<HTMLElement>(
      ".ui-empty__action button, .ui-empty__action a, .rd-bank-empty button, .rd-saved-more button, .rd-saved-toolbar a, .rd-saved-toolbar button",
    );
    fallback?.focus();
  }, [savedItems, savedCount, savedSubject, savedHasMore]);

  // Load personal notes for the currently visible Saved page items (bounded batch, or on retry).
  // An id counts as fetched only once its note has arrived; until then the row cannot be edited,
  // so an existing note is never shown as missing and then overwritten.
  useEffect(() => {
    if (tab !== "saved" || savedItems.length === 0) return;
    const missingIds = savedItems
      .map((item) => item.itemId)
      .filter((id) => !fetchedNoteIdsRef.current.has(id));
    if (missingIds.length === 0) return;
    const fetchNotes =
      act.getQuestionNotesAction ?? ctxActions.getQuestionNotesAction;
    let alive = true;
    const fail = (message?: string) => {
      const msg = message || "Could not load personal notes. Try again.";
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
        setNotesByItemId((prev) => ({ ...next, ...prev }));
      })
      .catch(() => {
        if (!alive) return;
        setSavedNotesLoading(false);
        fail();
      });
    return () => {
      alive = false;
    };
  }, [
    tab,
    savedItems,
    savedNotesRetryCount,
    act,
    ctxActions,
    announceAssertive,
  ]);

  // Debounce keyword search input in the Notes tab before hitting the server.
  useEffect(() => {
    const trimmed = notesQuery.trim();
    if (trimmed === notesDebouncedQuery) return;
    const timer = window.setTimeout(() => {
      setNotesDebouncedQuery(trimmed);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [notesQuery, notesDebouncedQuery]);

  // Lazy-load and server-search the first page of personal notes when the Notes tab is active.
  useEffect(() => {
    if (tab !== "notes") return;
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
    announcePolite(
      notesDebouncedQuery
        ? "Searching personal notes…"
        : "Loading personal notes…",
    );

    void searchNotes({
      query: notesDebouncedQuery || null,
      subject: notesSubject || null,
      limit: PAGE_FETCH_SIZE,
    }).then((res) => {
      if (reqId !== notesRequestRef.current) return;
      setNotesLoading(false);
      if (!res.ok) {
        setNotesError(res.message);
        announceAssertive(res.message);
        return;
      }
      setNotesItems(res.data.items);
      setNotesTotalMatching(res.data.totalMatching);
      setNotesCount(res.data.totalNotes);
      setNotesNextCursor(res.data.nextCursor);
      setNotesHasMore(res.data.hasMore);
      setNotesLoadedScope(scopeKey);
      setNotesByItemId((prev) => {
        const merged = { ...prev };
        for (const item of res.data.items) {
          merged[item.itemId] = item.note;
          fetchedNoteIdsRef.current.add(item.itemId);
        }
        return merged;
      });
      if (res.data.items.length === 0) {
        if (notesDebouncedQuery) {
          announcePolite(`No personal notes match “${notesDebouncedQuery}”.`);
        } else if (notesSubject) {
          announcePolite(`No personal notes in ${notesSubject}.`);
        } else {
          announcePolite("No personal notes found.");
        }
      } else {
        announcePolite(
          `Loaded ${res.data.items.length} of ${res.data.totalMatching} personal ${res.data.totalMatching === 1 ? "note" : "notes"}.`,
        );
      }
    });
  }, [
    tab,
    notesSubject,
    notesDebouncedQuery,
    notesLoadedScope,
    notesCount,
    act,
    ctxActions,
    notesRetryCount,
    announcePolite,
    announceAssertive,
  ]);

  // Restore focus cleanly after clearing a note in the Notes tab.
  useEffect(() => {
    const target = pendingNotesFocusRef.current;
    if (!target) return;
    pendingNotesFocusRef.current = null;
    if (target.type === "item") {
      const btn = notesEditBtnRefs.current.get(target.itemId);
      if (btn) {
        btn.focus();
        return;
      }
    }
    const fallback = notesPanelRef.current?.querySelector<HTMLElement>(
      ".ui-empty__action button, .ui-empty__action a, .rd-bank-empty button, .rd-saved-more button, .rd-notes-toolbar a, .rd-notes-toolbar button, .rd-notes-toolbar input",
    );
    fallback?.focus();
  }, [notesItems, notesCount, notesSubject, notesHasMore]);

  async function loadMoreSaved() {
    if (!savedHasMore || !savedNextCursor || savedLoadingMore) return;
    const cursor = parseCursor(savedNextCursor);
    if (!cursor) return;

    const reqId = ++savedRequestRef.current;
    setSavedLoadingMore(true);
    setSavedError(null);
    announcePolite("Loading more saved questions…");
    const subjectArg = savedSubject ? [savedSubject] : null;
    const tagsArg = selectedTags.length > 0 ? selectedTags : null;

    const res = await act.bankPageAction({
      subjects: subjectArg,
      sources: ["saved"],
      savedTags: tagsArg,
      seed: savedSeed,
      afterHash: cursor.hash,
      afterId: cursor.id,
      limit: PAGE_FETCH_SIZE,
    });

    if (reqId !== savedRequestRef.current) return;
    setSavedLoadingMore(false);
    if (!res.ok) {
      setSavedError(res.message);
      return;
    }

    const seen = new Set(savedItemsRef.current.map((item) => item.itemId));
    const addedCount = res.data.items.filter(
      (item) => !seen.has(item.itemId),
    ).length;
    setSavedItems((prev) => {
      const prevSeen = new Set(prev.map((item) => item.itemId));
      const added = res.data.items.filter((item) => !prevSeen.has(item.itemId));
      return [...prev, ...added];
    });
    const addedIds = res.data.items.map((item) => item.itemId);
    if (addedIds.length > 0) {
      void getSavedItemTagsAction(addedIds).then((tagRes) => {
        if (reqId !== savedRequestRef.current || !tagRes.ok || !tagRes.data)
          return;
        setItemTagsByItemId((prev) => ({ ...prev, ...tagRes.data }));
      });
    }
    setSavedNextCursor(res.data.nextCursor);
    setSavedHasMore(res.data.hasMore);
    announcePolite(
      addedCount > 0
        ? `Loaded ${addedCount} more saved ${addedCount === 1 ? "question" : "questions"}.`
        : "No more saved questions to load.",
    );
  }

  async function handleUnsave(itemId: string) {
    if (unsavingIds[itemId]) return;
    setUnsavingIds((prev) => ({ ...prev, [itemId]: true }));
    setSavedError(null);

    const res = await act.toggleSavedItemAction(itemId);

    setUnsavingIds((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });

    if (!res.ok) {
      setSavedError(res.message);
      return;
    }
    if (!res.data.saved) {
      const current = savedItemsRef.current;
      const idx = current.findIndex((item) => item.itemId === itemId);
      const removedItem = idx >= 0 ? current[idx] : null;
      const remaining = current.filter((item) => item.itemId !== itemId);
      if (remaining.length > 0) {
        const nextFocusItem = remaining[idx] ?? remaining[remaining.length - 1];
        pendingSavedFocusRef.current = {
          type: "item",
          itemId: nextFocusItem.itemId,
        };
      } else {
        pendingSavedFocusRef.current = { type: "empty" };
      }
      setSavedItems((prev) => prev.filter((item) => item.itemId !== itemId));
      setSavedCount((prev) => Math.max(0, prev - 1));
      setSavedTotalMatching((prev) =>
        prev !== null ? Math.max(0, prev - 1) : prev,
      );
      setItemTagsByItemId((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      if (editingTagsItemId === itemId) setEditingTagsItemId(null);
      void refreshTagSummary();
      announcePolite(
        removedItem
          ? `Removed ${removedItem.title} from saved questions.`
          : "Removed question from saved questions.",
      );
    }
  }

  function toggleTagFilter(tagKey: string) {
    setSelectedTags((prev) =>
      prev.includes(tagKey)
        ? prev.filter((k) => k !== tagKey)
        : [...prev, tagKey],
    );
    setSavedLoadedScope(null);
  }

  function clearTagFilters() {
    if (selectedTags.length === 0) return;
    setSelectedTags([]);
    setSavedLoadedScope(null);
  }

  async function handleToggleItemTag(
    itemId: string,
    tagKey: string,
  ): Promise<boolean> {
    if (tagBusyByItemKey[itemId]?.[tagKey]) return false;
    setTagErrorByItemId((prev) => ({ ...prev, [itemId]: null }));
    setTagBusyByItemKey((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? {}), [tagKey]: true },
    }));
    try {
      const res = await toggleSavedItemTagAction(itemId, tagKey);
      if (!res.ok) {
        setTagErrorByItemId((prev) => ({ ...prev, [itemId]: res.message }));
        return false;
      }
      setItemTagsByItemId((prev) => ({ ...prev, [itemId]: res.data.tags }));
      void refreshTagSummary();
      if (selectedTags.length > 0) {
        setSavedLoadedScope(null);
      }
      return true;
    } finally {
      setTagBusyByItemKey((prev) => ({
        ...prev,
        [itemId]: { ...(prev[itemId] ?? {}), [tagKey]: false },
      }));
    }
  }

  async function handleCreateTagForItem(
    itemId: string,
    label: string,
  ): Promise<{ ok: true; tag: BookmarkTag } | { ok: false; message: string }> {
    setTagErrorByItemId((prev) => ({ ...prev, [itemId]: null }));
    const created = await createBookmarkTagAction(label);
    if (!created.ok) return { ok: false, message: created.message };
    const attached = await toggleSavedItemTagAction(itemId, created.data.key);
    if (attached.ok) {
      setItemTagsByItemId((prev) => ({
        ...prev,
        [itemId]: attached.data.tags,
      }));
    } else {
      setTagErrorByItemId((prev) => ({ ...prev, [itemId]: attached.message }));
    }
    void refreshTagSummary();
    return { ok: true, tag: created.data };
  }

  async function handleCreateTag(
    label: string,
  ): Promise<{ ok: true; tag: BookmarkTag } | { ok: false; message: string }> {
    const res = await createBookmarkTagAction(label);
    if (!res.ok) return { ok: false, message: res.message };
    void refreshTagSummary();
    return { ok: true, tag: res.data };
  }

  async function handleRenameTag(
    tagId: string,
    label: string,
  ): Promise<{ ok: true; tag: BookmarkTag } | { ok: false; message: string }> {
    const res = await renameBookmarkTagAction(tagId, label);
    if (!res.ok) return { ok: false, message: res.message };
    void refreshTagSummary();
    return { ok: true, tag: res.data };
  }

  async function handleDeleteTag(
    tagId: string,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    const res = await deleteBookmarkTagAction(tagId);
    if (!res.ok) return { ok: false, message: res.message };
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
    return { ok: true };
  }

  async function loadMoreNotes() {
    if (!notesHasMore || !notesNextCursor || notesLoadingMore) return;
    const searchNotes =
      act.searchQuestionNotesAction ?? ctxActions.searchQuestionNotesAction;

    const reqId = ++notesRequestRef.current;
    setNotesLoadingMore(true);
    setNotesError(null);
    announcePolite("Loading more personal notes…");

    const res = await searchNotes({
      query: notesDebouncedQuery || null,
      subject: notesSubject || null,
      afterUpdatedAt: notesNextCursor.updatedAt,
      afterItemId: notesNextCursor.itemId,
      limit: PAGE_FETCH_SIZE,
    });

    if (reqId !== notesRequestRef.current) return;
    setNotesLoadingMore(false);
    if (!res.ok) {
      setNotesError(res.message);
      return;
    }

    const seen = new Set(notesItemsRef.current.map((item) => item.itemId));
    const addedCount = res.data.items.filter(
      (item) => !seen.has(item.itemId),
    ).length;
    setNotesItems((prev) => {
      const prevSeen = new Set(prev.map((item) => item.itemId));
      const added = res.data.items.filter((item) => !prevSeen.has(item.itemId));
      return [...prev, ...added];
    });
    setNotesTotalMatching(res.data.totalMatching);
    setNotesCount(res.data.totalNotes);
    setNotesNextCursor(res.data.nextCursor);
    setNotesHasMore(res.data.hasMore);
    setNotesByItemId((prev) => {
      const merged = { ...prev };
      for (const item of res.data.items) {
        merged[item.itemId] = item.note;
        fetchedNoteIdsRef.current.add(item.itemId);
      }
      return merged;
    });
    announcePolite(
      addedCount > 0
        ? `Loaded ${addedCount} more personal ${addedCount === 1 ? "note" : "notes"}.`
        : "No more personal notes to load.",
    );
  }

  async function handleSaveNote(
    itemId: string,
    text: string,
    origin: "saved" | "notes" = "saved",
  ): Promise<boolean> {
    if (noteBusyId === itemId) return false;
    const trimmed = text.trim();
    const hadNote = Boolean(notesByItemId[itemId]?.trim());
    setNoteErrorByItemId((prev) => ({ ...prev, [itemId]: null }));

    let savedNote: string | null = trimmed || null;
    let savedUpdatedAt: string | null = trimmed
      ? new Date().toISOString()
      : null;

    if (!preview) {
      const saveNote =
        act.saveQuestionNoteAction ?? ctxActions.saveQuestionNoteAction;
      setNoteBusyId(itemId);
      try {
        const res = await saveNote(itemId, trimmed);
        if (!res.ok) {
          setNoteErrorByItemId((prev) => ({ ...prev, [itemId]: res.message }));
          return false;
        }
        savedNote = res.data.note;
        savedUpdatedAt = res.data.updatedAt;
      } finally {
        setNoteBusyId(null);
      }
    }

    setNotesByItemId((prev) => ({ ...prev, [itemId]: savedNote }));
    fetchedNoteIdsRef.current.add(itemId);

    if (origin === "notes") {
      if (!savedNote) {
        const current = notesItemsRef.current;
        const idx = current.findIndex((item) => item.itemId === itemId);
        const removedItem = idx >= 0 ? current[idx] : null;
        const remaining = current.filter((item) => item.itemId !== itemId);
        if (remaining.length > 0) {
          const nextFocusItem =
            remaining[idx] ?? remaining[remaining.length - 1];
          pendingNotesFocusRef.current = {
            type: "item",
            itemId: nextFocusItem.itemId,
          };
        } else {
          pendingNotesFocusRef.current = { type: "empty" };
        }
        setNotesItems(remaining);
        setNotesCount((prev) => Math.max(0, prev - 1));
        setNotesTotalMatching((prev) => Math.max(0, prev - 1));
        setEditingNoteId(null);
        announcePolite(
          removedItem
            ? `Cleared note for ${removedItem.title}.`
            : "Personal note cleared.",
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
    } else {
      // Saved tab edit: keep Notes tab badge and list freshness in sync.
      if (!hadNote && savedNote) {
        setNotesCount((prev) => prev + 1);
      } else if (hadNote && !savedNote) {
        setNotesCount((prev) => Math.max(0, prev - 1));
      }
      setNotesLoadedScope(null);
    }

    return true;
  }

  const contrastSubjectList = useMemo(
    () => contrastSubjects(contrasts),
    [contrasts],
  );
  const visibleContrasts = useMemo(
    () => filterContrastCards(contrasts, contrastSubject, contrastQuery),
    [contrasts, contrastSubject, contrastQuery],
  );

  useEffect(() => {
    if (tab !== "contrast" || !contrastHasInteractedRef.current) return;
    const count = visibleContrasts.length;
    const trimmed = contrastQuery.trim();
    let message: string;
    if (count === 0) {
      if (trimmed) {
        message = `No contrast cards match “${trimmed}”.`;
      } else if (contrastSubject) {
        message = `No contrast cards in ${contrastSubject}.`;
      } else {
        message = "No contrast cards found.";
      }
    } else {
      message = `${count} contrast ${count === 1 ? "card" : "cards"} shown.`;
    }
    const debounceMs =
      contrastAnnounceModeRef.current === "debounced" ? 300 : 0;
    announcePolite(message, debounceMs);
  }, [
    tab,
    visibleContrasts.length,
    contrastSubject,
    contrastQuery,
    announcePolite,
  ]);

  const savedPracticeHref = useMemo(() => {
    const base = "/bank/practice?custom=1&sources=saved";
    const extras: string[] = [];
    if (savedSubject)
      extras.push(`subjects=${encodeURIComponent(savedSubject)}`);
    if (selectedTags.length > 0)
      extras.push(`tags=${encodeURIComponent(selectedTags.join(","))}`);
    return extras.length > 0 ? `${base}&${extras.join("&")}` : base;
  }, [savedSubject, selectedTags]);

  const activeScopedSavedCount =
    savedTotalMatching !== null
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

  const notesPracticeHref = notesSubject
    ? `/bank/practice?custom=1&sources=noted&subjects=${encodeURIComponent(notesSubject)}`
    : "/bank/practice?custom=1&sources=noted";

  const tabs: { id: BankTab; label: string; count: number }[] = [
    { id: "subjects", label: "Subjects", count: subjects.length },
    { id: "saved", label: "Saved", count: savedCount },
    { id: "notes", label: "Notes", count: notesCount },
    { id: "contrast", label: "Contrast cards", count: contrasts.length },
  ];

  return (
    <div className="rd-bank-hub">
      <SegmentedTabs
        mode="tablist"
        label="Questions views"
        value={tab}
        onChange={selectTab}
        items={tabs.map((t) => ({
          id: t.id,
          label: t.label,
          count: n(t.count),
          tabId: `bank-tab-${t.id}`,
          controls: `bank-panel-${t.id}`,
        }))}
      />

      {tab === "subjects" ? (
        <section
          id="bank-panel-subjects"
          role="tabpanel"
          aria-labelledby="bank-tab-subjects"
          className="rd-bank-panel"
        >
          {subjects.length === 0 ? (
            <div className="student-stack" style={{ marginTop: 18 }}>
              <EmptyState
                title="No questions yet."
                body="Questions appear here once they pass review."
                action={
                  <LinkButton href="/" variant="secondary">
                    Back to home
                  </LinkButton>
                }
              />
            </div>
          ) : (
            <div className="rd-bank-grid">
              <div className="rd-bank-builder">
                <SetBuilder
                  subjects={subjects}
                  initialCounts={poolCounts}
                  initialSetSize={savedSize}
                  defaultProfile={defaultProfile}
                  preview={preview}
                />
                <RecentCustomSets
                  initialRuns={recentRuns}
                  nowMs={nowMs}
                  preview={preview}
                  actions={act}
                />
              </div>
              <BankFilterList
                subjects={subjects}
                total={total}
                initialFilter={initialFilter}
                actions={actions}
              />
            </div>
          )}
        </section>
      ) : null}

      {tab === "saved" ? (
        <section
          ref={savedPanelRef}
          id="bank-panel-saved"
          role="tabpanel"
          aria-labelledby="bank-tab-saved"
          className="rd-bank-panel"
        >
          {savedCount === 0 ? (
            <div className="student-stack" style={{ marginTop: 18 }}>
              <EmptyState
                title="No saved questions yet."
                body="Bookmark any question while practising to collect tricky stems here for quick revision before your exam."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => selectTab("subjects")}
                  >
                    Browse subjects
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="rd-saved-wrap">
              <div className="rd-saved-toolbar">
                <LinkButton
                  href={savedPracticeHref}
                  variant="primary"
                  size="md"
                >
                  {savedPracticeLabel}
                </LinkButton>
                <div className="rd-saved-toolbar__filters">
                  {notesCount > 0 ? (
                    <Button
                      variant="ghost"
                      size="md"
                      onClick={() => selectTab("notes")}
                    >
                      View all notes{" "}
                      <span className="ui-num">({n(notesCount)})</span>
                    </Button>
                  ) : null}
                  {subjects.length > 1 ? (
                    <label className="rd-saved-filter">
                      <span className="sr-only">
                        Filter saved questions by subject
                      </span>
                      <select
                        className="rd-saved-filter__select"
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

              <div
                className="rd-saved-tags-strip"
                role="group"
                aria-label="Filter saved questions by revision label or tag"
              >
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
                {tagSummary.untaggedCount > 0 ||
                selectedTags.includes(UNTAGGED_TAG_KEY) ? (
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
                <button
                  type="button"
                  className="rd-saved-manage-btn"
                  onClick={() => setManageTagsOpen(true)}
                >
                  <Plus size={14} aria-hidden="true" focusable="false" />
                  <span>Manage tags</span>
                </button>
              </div>

              {savedError ? (
                <p className="ui-small rd-saved-error" role="alert">
                  {savedError}
                </p>
              ) : null}

              {savedNotesError ? (
                <div className="rd-saved-notes-error" role="alert">
                  <p className="ui-small rd-saved-notes-error__text">
                    {savedNotesError}
                  </p>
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
                <p className="rd-meta rd-bank-empty">
                  Loading saved questions…
                </p>
              ) : savedItems.length === 0 ? (
                <div className="rd-bank-empty">
                  <p className="rd-meta">
                    {selectedTags.length > 0
                      ? "No saved questions match the selected tags."
                      : savedSubject
                        ? `No saved questions in ${savedSubject}.`
                        : savedHasMore
                          ? "All items on this page were removed."
                          : "No saved questions found."}
                  </p>
                  {selectedTags.length > 0 ? (
                    <Button variant="ghost" onClick={clearTagFilters}>
                      Clear tag filters
                    </Button>
                  ) : savedSubject ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setSavedSubject("");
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
                    return (
                      <li key={item.itemId} className="rd-saved-row">
                        <div className="rd-saved-row__head">
                          <div className="rd-saved-row__meta">
                            {item.subject ? (
                              <span className="rd-pill">{item.subject}</span>
                            ) : null}
                            <span className="rd-saved-row__concept">
                              {item.title}
                            </span>
                          </div>
                          <div className="rd-saved-row__actions">
                            <button
                              type="button"
                              className="rd-saved-note-toggle"
                              aria-expanded={isEditing}
                              aria-label={`${noteText ? "Edit note" : "Add note"} for ${item.title}`}
                              disabled={!noteKnown}
                              onClick={() => {
                                setEditingNoteId(
                                  isEditing ? null : item.itemId,
                                );
                                setNoteErrorByItemId((prev) => ({
                                  ...prev,
                                  [item.itemId]: null,
                                }));
                              }}
                            >
                              {noteText ? "Edit note" : "Add note"}
                            </button>
                            <Button
                              ref={(el) => {
                                if (el)
                                  savedItemBtnRefs.current.set(item.itemId, el);
                                else
                                  savedItemBtnRefs.current.delete(item.itemId);
                              }}
                              variant="danger-ghost"
                              size="md"
                              loading={busy}
                              className="rd-saved-row__unsave"
                              onClick={() => void handleUnsave(item.itemId)}
                              aria-label={`Unsave ${item.title}`}
                            >
                              {busy ? "Removing…" : "Unsave"}
                            </Button>
                          </div>
                        </div>
                        <p className="rd-saved-row__stem">
                          {formatStemPreview(item.stem)}
                        </p>
                        <div className="rd-saved-row__tags">
                          {(itemTagsByItemId[item.itemId] ?? []).map(
                            (tagKey) => (
                              <span
                                key={tagKey}
                                className={
                                  isPresetBookmarkTagKey(tagKey)
                                    ? "rd-saved-tag-pill rd-saved-tag-pill--preset"
                                    : "rd-saved-tag-pill"
                                }
                              >
                                {resolveBookmarkTagLabel(
                                  tagKey,
                                  tagSummary.tags,
                                )}
                              </span>
                            ),
                          )}
                          <button
                            type="button"
                            className="rd-saved-tag-add"
                            aria-expanded={editingTagsItemId === item.itemId}
                            onClick={() => {
                              setEditingTagsItemId((prev) =>
                                prev === item.itemId ? null : item.itemId,
                              );
                              setTagErrorByItemId((prev) => ({
                                ...prev,
                                [item.itemId]: null,
                              }));
                            }}
                          >
                            <Plus
                              size={12}
                              aria-hidden="true"
                              focusable="false"
                            />
                            <span>Tag</span>
                          </button>
                        </div>
                        {editingTagsItemId === item.itemId ? (
                          <BookmarkTagBar
                            compact
                            assignedTags={itemTagsByItemId[item.itemId] ?? []}
                            availableTags={tagSummary.tags}
                            busyTags={tagBusyByItemKey[item.itemId]}
                            error={tagErrorByItemId[item.itemId] ?? null}
                            onToggleTag={(tagKey) =>
                              handleToggleItemTag(item.itemId, tagKey)
                            }
                            onCreateTag={(label) =>
                              handleCreateTagForItem(item.itemId, label)
                            }
                            onClose={() => setEditingTagsItemId(null)}
                          />
                        ) : null}
                        {isEditing ? (
                          <QuestionNoteEditor
                            note={noteText}
                            busy={noteBusyId === item.itemId}
                            error={noteErrorByItemId[item.itemId] ?? null}
                            itemLabel={item.title}
                            onSave={(text) =>
                              handleSaveNote(item.itemId, text, "saved")
                            }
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
                    {savedLoadingMore ? "Loading more…" : "Load more"}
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
      ) : null}

      {tab === "notes" ? (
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
                  <Button
                    variant="secondary"
                    onClick={() => selectTab("subjects")}
                  >
                    Browse subjects
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="rd-saved-wrap">
              <div className="rd-notes-toolbar">
                <LinkButton
                  href={notesPracticeHref}
                  variant="primary"
                  size="md"
                >
                  {notesSubject
                    ? `Practise noted in ${notesSubject}`
                    : `Practise noted (${n(notesCount)})`}
                </LinkButton>
                <div className="rd-bank-search rd-notes-toolbar__search">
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
                        setNotesQuery("");
                        setNotesDebouncedQuery("");
                      }}
                      aria-label="Clear search"
                    >
                      ×
                    </button>
                  ) : null}
                </div>
                {subjects.length > 1 ? (
                  <label className="rd-saved-filter">
                    <span className="sr-only">
                      Filter personal notes by subject
                    </span>
                    <select
                      className="rd-saved-filter__select"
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
                  <p className="ui-small rd-saved-notes-error__text">
                    {notesError}
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={notesLoading}
                    onClick={() => {
                      setNotesError(null);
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
                  {notesDebouncedQuery
                    ? "Searching personal notes…"
                    : "Loading personal notes…"}
                </p>
              ) : notesItems.length === 0 ? (
                <div className="rd-bank-empty">
                  <p className="rd-meta">
                    {notesDebouncedQuery
                      ? `No personal notes match “${notesDebouncedQuery}”.`
                      : notesSubject
                        ? `No personal notes in ${notesSubject}.`
                        : "No personal notes found."}
                  </p>
                  {notesDebouncedQuery || notesSubject ? (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setNotesQuery("");
                        setNotesDebouncedQuery("");
                        setNotesSubject("");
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
                    const updatedLabel = formatNoteUpdated(
                      item.updatedAt,
                      nowMs,
                    );
                    return (
                      <li key={item.itemId} className="rd-saved-row">
                        <div className="rd-saved-row__head">
                          <div className="rd-saved-row__meta">
                            {item.subject ? (
                              <span className="rd-pill">{item.subject}</span>
                            ) : null}
                            <span className="rd-saved-row__concept">
                              {item.title}
                            </span>
                          </div>
                          <div className="rd-saved-row__actions">
                            {updatedLabel ? (
                              <span className="rd-note-row__updated">
                                {updatedLabel}
                              </span>
                            ) : null}
                            <button
                              ref={(el) => {
                                if (el)
                                  notesEditBtnRefs.current.set(item.itemId, el);
                                else
                                  notesEditBtnRefs.current.delete(item.itemId);
                              }}
                              type="button"
                              className="rd-saved-note-toggle"
                              aria-expanded={isEditing}
                              aria-label={`Edit note for ${item.title}`}
                              onClick={() => {
                                setEditingNoteId(
                                  isEditing ? null : item.itemId,
                                );
                                setNoteErrorByItemId((prev) => ({
                                  ...prev,
                                  [item.itemId]: null,
                                }));
                              }}
                            >
                              Edit note
                            </button>
                          </div>
                        </div>
                        <p className="rd-saved-row__stem">
                          {formatStemPreview(item.stem)}
                        </p>
                        {isEditing ? (
                          <QuestionNoteEditor
                            note={item.note}
                            busy={noteBusyId === item.itemId}
                            error={noteErrorByItemId[item.itemId] ?? null}
                            itemLabel={item.title}
                            onSave={(text) =>
                              handleSaveNote(item.itemId, text, "notes")
                            }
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
                    {notesLoadingMore
                      ? "Loading more…"
                      : `Load more (${n(Math.max(0, notesTotalMatching - notesItems.length))} left)`}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {tab === "contrast" ? (
        <section
          id="bank-panel-contrast"
          role="tabpanel"
          aria-labelledby="bank-tab-contrast"
          className="rd-bank-panel"
        >
          {contrasts.length === 0 ? (
            <div className="student-stack" style={{ marginTop: 18 }}>
              <EmptyState
                title="No contrast cards yet."
                body="Clinician-reviewed look-alike comparisons appear here once released."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => selectTab("subjects")}
                  >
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
                    contrastAnnounceModeRef.current = "debounced";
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
                      contrastAnnounceModeRef.current = "immediate";
                      setContrastQuery("");
                    }}
                    aria-label="Clear search"
                  >
                    ×
                  </button>
                ) : null}
              </div>

              {contrastSubjectList.length > 1 ? (
                <div
                  className="rd-bank-chips"
                  role="group"
                  aria-label="Filter contrast cards by subject"
                >
                  <Chip
                    size="compact"
                    showCheck={false}
                    selected={contrastSubject === null}
                    count={n(contrasts.length)}
                    onClick={() => {
                      contrastHasInteractedRef.current = true;
                      contrastAnnounceModeRef.current = "immediate";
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
                          contrastAnnounceModeRef.current = "immediate";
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
                      contrastAnnounceModeRef.current = "immediate";
                      setContrastSubject(null);
                      setContrastQuery("");
                    }}
                  >
                    Clear filters
                  </Button>
                </div>
              ) : (
                <ul
                  className="rd-contrast-list"
                  aria-label="Look-alike contrast cards"
                >
                  {visibleContrasts.map((card) => (
                    <li key={card.cardId} className="rd-contrast-card">
                      <div className="rd-contrast-card__tags">
                        {card.subject ? (
                          <span className="rd-pill">{card.subject}</span>
                        ) : null}
                        <ReviewProvenance basis={card.reviewBasis} />
                      </div>
                      <h2 className="rd-contrast-card__title">
                        <Link
                          href={`/contrast/${card.cardId}`}
                          className="rd-contrast-card__link"
                        >
                          {card.titleA} vs {card.titleB}
                        </Link>
                      </h2>
                      <p className="rd-contrast-card__tell">{card.tell}</p>
                      <div className="rd-contrast-card__actions">
                        <LinkButton
                          href={`/contrast/${card.cardId}?practice=1`}
                          variant="ghost"
                          size="md"
                        >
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
      ) : null}
    </div>
  );
}
