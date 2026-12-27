"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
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
} from "../../lib/traps";
import {
  PAGE_FETCH_SIZE,
  parseCursor,
  type SetSize,
} from "../../lib/paged-run";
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
import { RecentCustomSets } from "./RecentCustomSets";
import { QuestionNoteEditor, QuestionNotePreview } from "./QuestionNoteEditor";
import { ReviewProvenance } from "./ReviewProvenance";
import { SetBuilder } from "./SetBuilder";

const n = (x: number) => x.toLocaleString("en-IN");

export type BankHubActions = Pick<
  StudentActions,
  | "bankPageAction"
  | "toggleSavedItemAction"
  | "createCustomRunAction"
  | "dismissCustomRunAction"
> &
  Partial<
    Pick<StudentActions, "getQuestionNotesAction" | "saveQuestionNoteAction">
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
  const { announceAssertive, announcePolite } = useAnnouncer();
  const [tab, setTab] = useState<BankTab>(initialTab);
  const [savedCount, setSavedCount] = useState<number>(poolCounts?.saved ?? 0);

  // Saved tab state (loaded lazily in pages via bankPageAction)
  const [savedSubject, setSavedSubject] = useState<string>("");
  const [savedItems, setSavedItems] = useState<PagedQuizItem[]>([]);
  const [savedNextCursor, setSavedNextCursor] = useState<string | null>(null);
  const [savedHasMore, setSavedHasMore] = useState(false);
  const [savedLoadedScope, setSavedLoadedScope] = useState<string | null>(null);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedLoadingMore, setSavedLoadingMore] = useState(false);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [unsavingIds, setUnsavingIds] = useState<Record<string, boolean>>({});
  const [hasNoteOnly, setHasNoteOnly] = useState(false);
  const [notesByItemId, setNotesByItemId] = useState<
    Record<string, string | null>
  >({});
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [notesRetryCount, setNotesRetryCount] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteBusyId, setNoteBusyId] = useState<string | null>(null);
  const [noteErrorByItemId, setNoteErrorByItemId] = useState<
    Record<string, string | null>
  >({});
  const savedRequestRef = useRef(0);
  const savedItemsRef = useRef<PagedQuizItem[]>(savedItems);
  savedItemsRef.current = savedItems;
  const savedPanelRef = useRef<HTMLElement | null>(null);
  const savedItemBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const pendingSavedFocusRef = useRef<
    { type: "item"; itemId: string } | { type: "empty" } | null
  >(null);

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
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "subjects") {
      url.searchParams.delete("tab");
    } else {
      url.searchParams.set("tab", next);
    }
    window.history.replaceState(null, "", url.toString());
  }

  // Lazy-load the first page of saved items when the Saved tab is active.
  useEffect(() => {
    if (tab !== "saved") return;
    if (savedCount === 0) {
      setSavedItems([]);
      setSavedNextCursor(null);
      setSavedHasMore(false);
      setSavedLoadedScope(savedSubject);
      return;
    }
    if (savedLoadedScope === savedSubject) return;

    const reqId = ++savedRequestRef.current;
    setSavedLoading(true);
    setSavedError(null);
    announcePolite("Loading saved questions…");
    const subjectArg = savedSubject ? [savedSubject] : null;

    void act
      .bankPageAction({
        subjects: subjectArg,
        sources: ["saved"],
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
        setSavedNextCursor(res.data.nextCursor);
        setSavedHasMore(res.data.hasMore);
        setSavedLoadedScope(savedSubject);
        if (!savedSubject) {
          setSavedCount(res.data.remainingFromPosition);
        }
        if (res.data.items.length === 0) {
          announcePolite(
            savedSubject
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
    savedLoadedScope,
    savedCount,
    savedSeed,
    act,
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

  // Load personal notes once when the Saved tab is active (or on retry).
  useEffect(() => {
    if (tab !== "saved" || notesLoaded || savedCount === 0) return;
    const fetchNotes =
      act.getQuestionNotesAction ?? ctxActions.getQuestionNotesAction;
    let alive = true;
    setNotesLoading(true);
    setNotesError(null);
    void fetchNotes(null)
      .then((res) => {
        if (!alive) return;
        setNotesLoading(false);
        if (!res.ok) {
          const msg =
            res.message || "Could not load personal notes. Try again.";
          setNotesError(msg);
          announceAssertive(msg);
          return;
        }
        setNotesLoaded(true);
        if (res.data) {
          const next: Record<string, string | null> = {};
          for (const [id, entry] of Object.entries(res.data)) {
            next[id] = entry.note;
          }
          setNotesByItemId((prev) => ({ ...next, ...prev }));
        }
      })
      .catch(() => {
        if (!alive) return;
        setNotesLoading(false);
        const msg = "Could not load personal notes. Try again.";
        setNotesError(msg);
        announceAssertive(msg);
      });
    return () => {
      alive = false;
    };
  }, [
    tab,
    notesLoaded,
    notesRetryCount,
    savedCount,
    act,
    ctxActions,
    announceAssertive,
  ]);

  async function loadMoreSaved() {
    if (!savedHasMore || !savedNextCursor || savedLoadingMore) return;
    const cursor = parseCursor(savedNextCursor);
    if (!cursor) return;

    const reqId = ++savedRequestRef.current;
    setSavedLoadingMore(true);
    setSavedError(null);
    announcePolite("Loading more saved questions…");
    const subjectArg = savedSubject ? [savedSubject] : null;

    const res = await act.bankPageAction({
      subjects: subjectArg,
      sources: ["saved"],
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
      announcePolite(
        removedItem
          ? `Removed ${removedItem.title} from saved questions.`
          : "Removed question from saved questions.",
      );
    }
  }

  async function handleSaveNote(
    itemId: string,
    text: string,
  ): Promise<boolean> {
    if (noteBusyId === itemId) return false;
    const trimmed = text.trim();
    setNoteErrorByItemId((prev) => ({ ...prev, [itemId]: null }));
    if (preview) {
      setNotesByItemId((prev) => ({ ...prev, [itemId]: trimmed || null }));
      return true;
    }
    const saveNote =
      act.saveQuestionNoteAction ?? ctxActions.saveQuestionNoteAction;
    setNoteBusyId(itemId);
    try {
      const res = await saveNote(itemId, trimmed);
      if (!res.ok) {
        setNoteErrorByItemId((prev) => ({ ...prev, [itemId]: res.message }));
        return false;
      }
      setNotesByItemId((prev) => ({ ...prev, [itemId]: res.data.note }));
      return true;
    } finally {
      setNoteBusyId(null);
    }
  }

  const visibleSavedItems = useMemo(() => {
    if (!hasNoteOnly || !notesLoaded) return savedItems;
    return savedItems.filter((item) =>
      Boolean(notesByItemId[item.itemId]?.trim()),
    );
  }, [hasNoteOnly, notesByItemId, notesLoaded, savedItems]);

  const notedCount = useMemo(
    () =>
      savedItems.filter((item) => Boolean(notesByItemId[item.itemId]?.trim()))
        .length,
    [notesByItemId, savedItems],
  );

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

  const savedPracticeHref = savedSubject
    ? `/bank/practice?custom=1&sources=saved&subjects=${encodeURIComponent(savedSubject)}`
    : "/bank/practice?custom=1&sources=saved";

  const tabs: { id: BankTab; label: string; count: number }[] = [
    { id: "subjects", label: "Subjects", count: subjects.length },
    { id: "saved", label: "Saved", count: savedCount },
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
                  {savedSubject
                    ? `Practise saved in ${savedSubject}`
                    : `Practise saved (${n(savedCount)})`}
                </LinkButton>
                <div className="rd-saved-toolbar__filters">
                  <button
                    type="button"
                    className="ui-chip"
                    aria-pressed={hasNoteOnly}
                    disabled={!notesLoaded}
                    onClick={() => setHasNoteOnly((v) => !v)}
                  >
                    Has note
                    {notesLoaded && notedCount > 0 ? (
                      <span className="ui-num"> ({n(notedCount)})</span>
                    ) : null}
                  </button>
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

              {savedError ? (
                <p className="ui-small rd-saved-error" role="alert">
                  {savedError}
                </p>
              ) : null}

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
                      setNotesRetryCount((c) => c + 1);
                    }}
                  >
                    Retry notes
                  </Button>
                </div>
              ) : null}

              {savedLoading && savedItems.length === 0 ? (
                <p className="rd-meta rd-bank-empty">
                  Loading saved questions…
                </p>
              ) : visibleSavedItems.length === 0 ? (
                <div className="rd-bank-empty">
                  <p className="rd-meta">
                    {hasNoteOnly
                      ? "No saved questions with a personal note in this view."
                      : savedSubject
                        ? `No saved questions in ${savedSubject}.`
                        : savedHasMore
                          ? "All items on this page were removed."
                          : "No saved questions found."}
                  </p>
                  {hasNoteOnly ? (
                    <Button
                      variant="ghost"
                      onClick={() => setHasNoteOnly(false)}
                    >
                      Show all saved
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
                  {visibleSavedItems.map((item) => {
                    const busy = Boolean(unsavingIds[item.itemId]);
                    const noteText = notesByItemId[item.itemId] ?? null;
                    const isEditing = editingNoteId === item.itemId;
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
                    {savedLoadingMore ? "Loading more…" : "Load more"}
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
