"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "../ui/Button";
import { Chip, Tag } from "../ui/Chip";
import { DateField, NumberField, SelectField, TextField } from "../ui/Field";
import { FileUploadButton } from "../ui/FileUploadButton";
import { RadioGroup } from "../ui/RadioGroup";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Sheet } from "../ui/Sheet";
import { useAnnouncer } from "../ui/LiveRegion";
import { searchConcepts } from "../../lib/concept-search";
import type { ConceptEntry } from "../../lib/concept-search";
import type { Subject } from "../../lib/traps";
import {
  MAX_APKG_BYTES,
  MAX_CSV_TSV_BYTES,
  MAX_IMPORT_ROWS,
  deterministicRequestKey,
  fetchReleasedConceptLabels,
  matchImportRows,
  parseAnkiTsv,
  parseGtBulkInput,
  submitBatchEntries,
  supplementUnmatchedWithReleased,
  type BatchEntryInput,
  type MatchedImportRow,
  type ParsedImportRow,
} from "../../lib/bulk-import";
import { PREVIEW_INDEX, previewActions, realActions } from "./actions";
import { BulkImportReview, type RowSaveState } from "./BulkImportReview";
import { loadConceptIndex } from "./concept-index";
import { formatDraftTime, plural, todayLocal } from "./format";
import { EntryStatusGlyph, TrapTallyBadge } from "../svg/ExamPrimitives";
import { Chevron } from "./Chevron";

const DRAFT_KEY = "recall.log.v1";
const LAST_PLATFORM_KEY = "recall.log.lastPlatform";
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RESULT_LIMIT = 8;
const PLATFORMS = [
  "Marrow",
  "PrepLadder",
  "Cerebellum",
  "DAMS",
  "eGurukul",
  "Other",
] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Step = "details" | "traps";
type Form = {
  platform: string;
  name: string;
  takenOn: string;
  nextOn: string;
  answered: string;
  flagged: string;
};
type FieldErrors = Partial<Record<keyof Form, string>>;
type EntryStatus = "saving" | "saved" | "failed";
type Entry = {
  key: string;
  serverId: string | null;
  conceptId: string | null;
  notListedSubject: string | null;
  title: string;
  subject: string;
  questionNo: string;
  keyDisputed: boolean;
  status: EntryStatus;
};
type Draft = {
  v: 1;
  startedAt: number;
  step: Step;
  gtId: string | null;
  form: Form;
  entries: Entry[];
};

const EMPTY_FORM: Form = {
  platform: "",
  name: "",
  takenOn: "",
  nextOn: "",
  answered: "",
  flagged: "",
};

// An entry's key doubles as its request key, so retrying a failed save never saves it twice.
const newKey = () => crypto.randomUUID();

/** Returns the number, null when blank, or undefined when the text is not a whole number from 0 to 300. */
function optionalCount(text: string): number | null | undefined {
  if (text.trim() === "") return null;
  const n = Number(text);
  return Number.isInteger(n) && n >= 0 && n <= 300 ? n : undefined;
}

function parseDraft(raw: string): Draft | null {
  try {
    const d = JSON.parse(raw) as Partial<Draft>;
    if (d.v !== 1 || typeof d.startedAt !== "number") return null;
    if (d.step !== "details" && d.step !== "traps") return null;
    if (d.gtId !== null && typeof d.gtId !== "string") return null;
    if (!d.form || !Array.isArray(d.entries)) return null;
    return d as Draft;
  } catch {
    return null;
  }
}

function formatDateSummary(takenOn: string, today: string): string {
  if (!takenOn || takenOn === today) return "Today";
  const [y, m, d] = takenOn.split("-").map(Number);
  if (!y || !m || !d) return takenOn;
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

export function LogFlow({
  subjects,
  preview = false,
  tipSlot = null,
}: {
  subjects: readonly Subject[];
  preview?: boolean;
  tipSlot?: ReactNode;
}) {
  const act = preview ? previewActions : realActions;
  const router = useRouter();
  const { announceAssertive, announcePolite } = useAnnouncer();

  const [step, setStep] = useState<Step>("details");
  const [gtId, setGtId] = useState<string | null>(null);
  const [otherPlatform, setOtherPlatform] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [startedAt, setStartedAt] = useState<number>(() => Date.now());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [restoredFromDraft, setRestoredFromDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discardError, setDiscardError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pendingFocus, setPendingFocus] = useState<keyof Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  // Set synchronously: two taps in one frame both see busy === false.
  const sending = useRef(false);
  // One request key per GT until it is logged, reused if the form is sent again.
  const gtKey = useRef<string | null>(null);
  const firstPlatformRadioRef = useRef<HTMLButtonElement | null>(null);

  const [index, setIndex] = useState<ConceptEntry[] | null>(null);
  const [indexFailed, setIndexFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [released, setReleased] = useState<{
    term: string;
    matches: ConceptEntry[];
    failed: boolean;
  } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [listDismissed, setListDismissed] = useState(false);
  const [questionNo, setQuestionNo] = useState("");
  const [keyDisputed, setKeyDisputed] = useState(false);
  const [showNotListed, setShowNotListed] = useState(false);
  const [notListedSubject, setNotListedSubject] = useState("");

  // Bulk import & Anki deck import tab state
  const [detailsMode, setDetailsMode] = useState<"gt" | "anki">("gt");
  const [inputMode, setInputMode] = useState<"single" | "bulk" | "anki">(
    "single",
  );
  const [bulkText, setBulkText] = useState("");
  const [bulkError, setBulkError] = useState<{
    error: string;
    recovery: string;
  } | null>(null);
  const [bulkMatching, setBulkMatching] = useState(false);
  const [bulkRows, setBulkRows] = useState<MatchedImportRow[] | null>(null);
  const [bulkTruncated, setBulkTruncated] = useState<{
    shown: number;
    total: number;
  } | null>(null);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkRowStatus, setBulkRowStatus] = useState<
    Record<string, { state: RowSaveState; error?: string | null }>
  >({});

  // Anki deck import state
  const [ankiParsing, setAnkiParsing] = useState(false);
  const [ankiError, setAnkiError] = useState<{
    error: string;
    recovery: string;
  } | null>(null);
  const [ankiDeckName, setAnkiDeckName] = useState("Anki import");
  const [ankiBatchKey, setAnkiBatchKey] = useState<string | null>(null);
  const [ankiGtId, setAnkiGtId] = useState<string | null>(null);
  const [ankiRows, setAnkiRows] = useState<MatchedImportRow[] | null>(null);
  const [ankiTruncated, setAnkiTruncated] = useState<{
    shown: number;
    total: number;
  } | null>(null);
  const [ankiSaving, setAnkiSaving] = useState(false);
  const [ankiRowStatus, setAnkiRowStatus] = useState<
    Record<string, { state: RowSaveState; error?: string | null }>
  >({});
  const [ankiDoneNotice, setAnkiDoneNotice] = useState<string | null>(null);
  const term = query.trim();
  const lookupReleased =
    !preview && step === "traps" && term.length >= 2 && term.length <= 80;
  const searchingReleased = lookupReleased && released?.term !== term;
  const results = useMemo(() => {
    if (term.length < 2) return [];
    const listed = index ? searchConcepts(index, term, RESULT_LIMIT) : [];
    const current =
      lookupReleased && released?.term === term ? released.matches : [];
    const ids = new Set(current.map((c) => c.id));
    return [...current, ...listed.filter((c) => !ids.has(c.id))].slice(
      0,
      RESULT_LIMIT,
    );
  }, [index, lookupReleased, released, term]);
  const noMatch =
    term.length >= 2 &&
    !searchingReleased &&
    (indexFailed ||
      index !== null ||
      (lookupReleased && released?.term === term)) &&
    results.length === 0;
  const listOpen = results.length > 0 && !listDismissed;
  const activeIndex = listOpen
    ? Math.max(
        0,
        results.findIndex((c) => c.id === activeId),
      )
    : -1;

  // Restore an in-progress log from this phone, or start a fresh one.
  useEffect(() => {
    if (preview) {
      setIndex(PREVIEW_INDEX);
      setForm((f) => ({ ...f, takenOn: todayLocal() }));
      setReady(true);
      return;
    }
    const raw = window.localStorage.getItem(DRAFT_KEY);
    const draft = raw ? parseDraft(raw) : null;
    if (draft && Date.now() - draft.startedAt < DRAFT_MAX_AGE_MS) {
      setStep(draft.step);
      setGtId(draft.gtId);
      setForm(draft.form);
      setStartedAt(draft.startedAt);
      setEntries(
        draft.entries.map((e) =>
          e.status === "saved" ? e : { ...e, status: "failed" as const },
        ),
      );
      setRestoredFromDraft(true);
      const restoredNotice = `Continuing your GT log from ${formatDraftTime(draft.startedAt)}.`;
      announcePolite(restoredNotice);
    } else {
      window.localStorage.removeItem(DRAFT_KEY);
      const lastPlatform = window.localStorage.getItem(LAST_PLATFORM_KEY) ?? "";
      setForm((f) => ({ ...f, platform: lastPlatform, takenOn: todayLocal() }));
    }
    setReady(true);
  }, [preview]);

  // Load the concept index once the traps step is shown.
  useEffect(() => {
    if (preview || step !== "traps" || index || indexFailed) return;
    loadConceptIndex()
      .then(setIndex)
      .catch(() => setIndexFailed(true));
  }, [step, index, indexFailed, preview]);

  // Supplement the locally cached labels with names from the active, already released catalog.
  useEffect(() => {
    if (!lookupReleased) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/released-concept-labels", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ q: term }),
          signal: controller.signal,
        });
        if (!response.ok) throw Error("Released concept lookup");
        const { concepts } = (await response.json()) as {
          concepts: ConceptEntry[];
        };
        if (!controller.signal.aborted)
          setReleased({ term, matches: concepts, failed: false });
      } catch {
        if (!controller.signal.aborted)
          setReleased({ term, matches: [], failed: true });
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lookupReleased, term]);

  // Save the draft after every change, but only once there is something to keep.
  useEffect(() => {
    if (!ready || preview) return;
    const hasContent =
      gtId !== null ||
      entries.length > 0 ||
      form.name.trim() !== "" ||
      form.platform.trim() !== "";
    if (!hasContent) {
      window.localStorage.removeItem(DRAFT_KEY);
      return;
    }
    const draft: Draft = { v: 1, startedAt, step, gtId, form, entries };
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [ready, preview, startedAt, step, gtId, form, entries]);

  const isPresetPlatform =
    (PLATFORMS as readonly string[]).includes(form.platform) &&
    form.platform !== "Other";
  const showCustomPlatform =
    otherPlatform || (form.platform !== "" && !isPresetPlatform);

  useEffect(() => {
    if (!pendingFocus) return;
    if (pendingFocus === "platform") {
      if (showCustomPlatform) {
        document.getElementById("log-platform-name")?.focus();
      } else {
        firstPlatformRadioRef.current?.focus();
      }
    } else {
      const idByField: Record<Exclude<keyof Form, "platform">, string> = {
        name: "log-test-name",
        takenOn: "log-taken-on",
        nextOn: "log-next-on",
        answered: "log-answered",
        flagged: "log-flagged",
      };
      document.getElementById(idByField[pendingFocus])?.focus();
    }
    setPendingFocus(null);
  }, [pendingFocus, showCustomPlatform, dateOpen, scoreOpen]);

  function setField(name: keyof Form, value: string) {
    setForm((f) => ({ ...f, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      if (Object.keys(next).length === 0) setError(null);
      return next;
    });
  }

  function validateStep1(): FieldErrors {
    const next: FieldErrors = {};
    const platform = form.platform.trim();
    const name = form.name.trim();
    if (platform.length === 0) {
      next.platform = showCustomPlatform
        ? "Enter the platform name."
        : "Choose which test platform you used.";
    } else if (platform.length > 40) {
      next.platform = "Platform name must be 40 characters or fewer.";
    }
    if (name.length === 0) {
      next.name = "Enter a test name.";
    } else if (name.length > 80) {
      next.name = "Test name must be 80 characters or fewer.";
    }
    if (!DATE.test(form.takenOn)) {
      next.takenOn = "Enter the date you took the test.";
    }
    if (form.nextOn !== "" && !DATE.test(form.nextOn)) {
      next.nextOn = "Enter a valid date for your next GT.";
    }
    const answered = optionalCount(form.answered);
    const flagged = optionalCount(form.flagged);
    if (answered === undefined) {
      next.answered = "Enter a whole number from 0 to 300.";
    }
    if (flagged === undefined) {
      next.flagged = "Enter a whole number from 0 to 300.";
    } else if (
      answered !== undefined &&
      answered !== null &&
      flagged !== null &&
      flagged > answered
    ) {
      next.flagged = "Flagged count cannot exceed questions answered.";
    }
    return next;
  }

  async function startLogging(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !ready) return;
    const nextErrors = validateStep1();
    const invalidOrder: Array<keyof Form> = [
      "platform",
      "name",
      "takenOn",
      "nextOn",
      "answered",
      "flagged",
    ];
    const firstInvalid = invalidOrder.find((key) => Boolean(nextErrors[key]));
    if (firstInvalid) {
      setFieldErrors(nextErrors);
      if (nextErrors.takenOn || nextErrors.nextOn) setDateOpen(true);
      if (nextErrors.answered || nextErrors.flagged) setScoreOpen(true);
      const count = Object.keys(nextErrors).length;
      setError(
        count === 1
          ? nextErrors[firstInvalid]!
          : `Please fix the ${count} highlighted fields before continuing.`,
      );
      setPendingFocus(firstInvalid);
      return;
    }
    setFieldErrors({});
    sending.current = true;
    setBusy(true);
    setError(null);
    const payload = {
      platform: form.platform.trim(),
      name: form.name.trim(),
      takenOn: form.takenOn,
      nextOn: form.nextOn === "" ? null : form.nextOn,
      answered: optionalCount(form.answered) ?? null,
      flagged: optionalCount(form.flagged) ?? null,
    };
    if (gtId) {
      const r = await act.updateGtAction({ gtId, ...payload });
      sending.current = false;
      setBusy(false);
      if (!r.ok) {
        setError(r.message);
        announceAssertive(r.message);
        return;
      }
      if (!preview)
        window.localStorage.setItem(LAST_PLATFORM_KEY, payload.platform);
      setStep("traps");
      return;
    }
    gtKey.current ??= newKey();
    const r = await act.logGtAction({
      requestKey: gtKey.current,
      ...payload,
    });
    sending.current = false;
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      announceAssertive(r.message);
      return;
    }
    if (!preview)
      window.localStorage.setItem(LAST_PLATFORM_KEY, payload.platform);
    setGtId(r.data);
    setStep("traps");
  }

  async function save(
    key: string,
    gt: string,
    payload: Pick<
      Entry,
      "conceptId" | "notListedSubject" | "questionNo" | "keyDisputed"
    >,
  ) {
    setEntries((list) =>
      list.map((e) => (e.key === key ? { ...e, status: "saving" } : e)),
    );
    const r = await act.addEntryAction({
      gtId: gt,
      conceptId: payload.conceptId,
      notListedSubject: payload.notListedSubject,
      questionNo: payload.questionNo === "" ? null : payload.questionNo,
      keyDisputed: payload.keyDisputed,
      requestKey: key,
    });
    setEntries((list) =>
      list.map((e) => {
        if (e.key !== key) return e;
        return r.ok
          ? { ...e, status: "saved", serverId: r.data }
          : { ...e, status: "failed" };
      }),
    );
  }

  function addEntry(draft: Omit<Entry, "key" | "serverId" | "status">) {
    if (!gtId) return;
    const entry: Entry = {
      ...draft,
      key: newKey(),
      serverId: null,
      status: "saving",
    };
    setEntries((list) => [...list, entry]);
    setNotice(null);
    setQuery("");
    setActiveId(null);
    setListDismissed(false);
    setQuestionNo("");
    setKeyDisputed(false);
    setShowNotListed(false);
    setNotListedSubject("");
    document.getElementById("concept-search")?.focus();
    navigator.vibrate?.(10);
    void save(entry.key, gtId, entry);
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (!listOpen) return;
      event.preventDefault();
      setListDismissed(true);
      setActiveId(null);
      return;
    }
    if (!listOpen) {
      if (
        (event.key === "ArrowDown" || event.key === "ArrowUp") &&
        results.length > 0
      ) {
        event.preventDefault();
        setListDismissed(false);
        setActiveId(
          event.key === "ArrowUp"
            ? results[results.length - 1].id
            : results[0].id,
        );
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveId(results[(activeIndex + 1) % results.length].id);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveId(
        results[(activeIndex - 1 + results.length) % results.length].id,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      addConcept(results[activeIndex] ?? results[0]);
    }
  }

  function addConcept(concept: ConceptEntry) {
    addEntry({
      conceptId: concept.id,
      notListedSubject: null,
      title: concept.t,
      subject: concept.s,
      questionNo,
      keyDisputed,
    });
  }

  function addNotListed() {
    if (notListedSubject === "") return;
    addEntry({
      conceptId: null,
      notListedSubject,
      title: query.trim(),
      subject: notListedSubject,
      questionNo,
      keyDisputed,
    });
  }

  async function retry(entry: Entry) {
    if (!gtId) return;
    await save(entry.key, gtId, entry);
  }

  const remainingSlots = Math.max(0, MAX_IMPORT_ROWS - entries.length);

  async function matchBulkSource(
    rawText: string,
    mode: "auto" | "csv" | "lines",
  ) {
    setBulkError(null);
    setBulkRowStatus({});
    if (remainingSlots <= 0) {
      setBulkError({
        error: `This test already has the maximum of ${MAX_IMPORT_ROWS} logged traps.`,
        recovery:
          "Remove an existing trap or finish this test and start a new one.",
      });
      return;
    }

    const parsed = parseGtBulkInput(rawText, mode, remainingSlots);
    if (!parsed.ok) {
      setBulkError({ error: parsed.error, recovery: parsed.recovery });
      return;
    }

    setBulkMatching(true);
    try {
      let currentIndex = index;
      if (!currentIndex && !preview) {
        try {
          currentIndex = await loadConceptIndex();
          setIndex(currentIndex);
        } catch {
          setIndexFailed(true);
          currentIndex = [];
        }
      }
      const baseIndex = currentIndex ?? [];
      let matched = matchImportRows(parsed.rows, baseIndex, subjects, {
        namespace: gtId ?? "gt-bulk",
      });
      if (!preview) {
        matched = await supplementUnmatchedWithReleased(
          matched,
          fetchReleasedConceptLabels,
        );
      }
      setBulkRows(matched);
      setBulkTruncated(
        parsed.truncated
          ? { shown: parsed.rows.length, total: parsed.totalFound }
          : null,
      );
    } finally {
      setBulkMatching(false);
    }
  }

  async function handleBulkCsvFile(file: File) {
    if (file.size > MAX_CSV_TSV_BYTES) {
      setBulkError({
        error: "This CSV file exceeds the 1 MB limit.",
        recovery:
          "Split the file into smaller batches of up to 60 rows, or paste the topics below.",
      });
      return;
    }
    try {
      const text = await file.text();
      setBulkText(text);
      await matchBulkSource(text, "csv");
    } catch {
      setBulkError({
        error: "Could not read that CSV file.",
        recovery:
          "Check that the file is UTF-8 plain text or paste the topics directly.",
      });
    }
  }

  function updateBulkRow(id: string, patch: Partial<MatchedImportRow>) {
    setBulkRows((prev) =>
      prev ? prev.map((r) => (r.id === id ? { ...r, ...patch } : r)) : prev,
    );
  }

  function toggleAllBulkRows(selected: boolean) {
    setBulkRows((prev) =>
      prev
        ? prev.map((r) =>
            bulkRowStatus[r.id]?.state === "saved" ? r : { ...r, selected },
          )
        : prev,
    );
  }

  async function submitBulkRows(onlyFailed = false) {
    if (!gtId || !bulkRows || bulkSubmitting) return;
    const targets = bulkRows.filter((r) => {
      if (!r.selected) return false;
      if (r.conceptId === null && !r.notListedSubject) return false;
      const st = bulkRowStatus[r.id]?.state;
      if (st === "saved") return false;
      return onlyFailed ? st === "failed" : true;
    });
    if (targets.length === 0) return;

    setBulkSubmitting(true);
    setNotice(null);

    // Prepare saving status and add any new entries to the main entries list.
    const nextStatus: Record<
      string,
      { state: RowSaveState; error?: string | null }
    > = { ...bulkRowStatus };
    for (const row of targets) {
      nextStatus[row.id] = { state: "saving" };
    }
    setBulkRowStatus(nextStatus);

    setEntries((prev) => {
      const byKey = new Map(prev.map((e) => [e.key, e]));
      for (const row of targets) {
        const chosen = row.candidates.find((c) => c.id === row.conceptId);
        const entry: Entry = {
          key: row.requestKey,
          serverId: byKey.get(row.requestKey)?.serverId ?? null,
          conceptId: row.conceptId,
          notListedSubject: row.conceptId ? null : row.notListedSubject,
          title: chosen ? chosen.t : row.rawText,
          subject: chosen ? chosen.s : (row.notListedSubject ?? ""),
          questionNo: row.questionNo,
          keyDisputed: row.keyDisputed,
          status: "saving",
        };
        byKey.set(row.requestKey, entry);
      }
      return Array.from(byKey.values());
    });

    const batchInputs: BatchEntryInput[] = targets.map((row) => ({
      id: row.id,
      requestKey: row.requestKey,
      gtId,
      conceptId: row.conceptId,
      notListedSubject: row.conceptId ? null : row.notListedSubject,
      questionNo: row.questionNo === "" ? null : row.questionNo,
      keyDisputed: row.keyDisputed,
    }));

    const settled = await submitBatchEntries(batchInputs, act.addEntryAction, {
      concurrency: 3,
      onRowSettled: (res) => {
        setBulkRowStatus((prev) => ({
          ...prev,
          [res.id]: { state: res.ok ? "saved" : "failed", error: res.error },
        }));
        setEntries((list) =>
          list.map((e) =>
            e.key === res.requestKey
              ? res.ok
                ? { ...e, status: "saved", serverId: res.serverId }
                : { ...e, status: "failed" }
              : e,
          ),
        );
      },
    });

    setBulkSubmitting(false);
    const failed = settled.filter((r) => !r.ok).length;
    const saved = settled.filter((r) => r.ok).length;
    if (failed === 0) {
      setBulkRows(null);
      setBulkText("");
      setBulkTruncated(null);
      setBulkRowStatus({});
      const doneNotice = `Added ${plural(saved, "trap", "traps")} from bulk import.`;
      setNotice(doneNotice);
      announcePolite(doneNotice);
    } else {
      setNotice(
        `Saved ${saved} of ${settled.length}. Retry the ${failed} failed ${failed === 1 ? "row" : "rows"} below.`,
      );
    }
  }

  function reportAnkiError(err: string, recovery: string) {
    setAnkiError({ error: err, recovery });
    announceAssertive(`${err} ${recovery}`);
  }

  async function matchAnkiCards(
    cards: ParsedImportRow[],
    deckName: string,
    truncatedInfo: { shown: number; total: number } | null,
  ) {
    let currentIndex = preview ? PREVIEW_INDEX : index;
    if (!currentIndex) {
      try {
        currentIndex = await loadConceptIndex();
        setIndex(currentIndex);
      } catch {
        currentIndex = [];
      }
    }
    const batchNs = `anki-${deckName}-${todayLocal()}`;
    let matched = matchImportRows(cards, currentIndex, subjects, {
      namespace: batchNs,
    });
    if (!preview) {
      matched = await supplementUnmatchedWithReleased(
        matched,
        fetchReleasedConceptLabels,
      );
    }
    setAnkiDeckName(deckName.slice(0, 60) || "Anki import");
    setAnkiBatchKey(
      deterministicRequestKey(
        batchNs,
        `${cards.length}:${cards[0]?.rawText ?? ""}`,
      ),
    );
    setAnkiGtId(null);
    setAnkiRows(matched);
    setAnkiTruncated(truncatedInfo);
    setAnkiRowStatus({});
    setAnkiDoneNotice(null);
  }

  async function handleAnkiFile(file: File) {
    setAnkiError(null);
    setAnkiDoneNotice(null);
    const lower = file.name.toLowerCase();
    const isApkg = lower.endsWith(".apkg");
    const isText = lower.endsWith(".tsv") || lower.endsWith(".txt");

    if (!isApkg && !isText) {
      reportAnkiError(
        "Unsupported file type.",
        "Upload an Anki packaged deck (.apkg) or tab-separated notes file (.tsv or .txt).",
      );
      return;
    }

    if (isApkg && file.size > MAX_APKG_BYTES) {
      reportAnkiError(
        "This .apkg file exceeds the 10 MB limit.",
        "Export a smaller deck without media, or export notes as a .tsv text file (up to 1 MB).",
      );
      return;
    }

    if (isText && file.size > MAX_CSV_TSV_BYTES) {
      reportAnkiError(
        "This text file exceeds the 1 MB limit.",
        "Split your Anki export into batches of up to 60 cards and try again.",
      );
      return;
    }

    setAnkiParsing(true);
    try {
      if (isText) {
        const text = await file.text();
        const parsed = parseAnkiTsv(text, MAX_IMPORT_ROWS);
        if (!parsed.ok) {
          reportAnkiError(parsed.error, parsed.recovery);
          return;
        }
        const deckTitle =
          file.name.replace(/\.(tsv|txt)$/i, "").trim() || "Anki import";
        await matchAnkiCards(
          parsed.rows,
          deckTitle,
          parsed.truncated
            ? { shown: parsed.rows.length, total: parsed.totalFound }
            : null,
        );
      } else {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch("/api/anki/parse", { method: "POST", body });
        const data = (await res.json().catch(() => null)) as
          | {
              deckName: string;
              cards: ParsedImportRow[];
              totalFound: number;
              truncated: boolean;
            }
          | { error?: string; recovery?: string }
          | null;
        if (!res.ok || !data || !("cards" in data)) {
          reportAnkiError(
            (data && "error" in data && data.error) ||
              "Could not read this .apkg archive.",
            (data && "recovery" in data && data.recovery) ||
              'In Anki Desktop, export with "Support older Anki versions" checked, or export as a .tsv text file.',
          );
          return;
        }
        await matchAnkiCards(
          data.cards,
          data.deckName || "Anki import",
          data.truncated
            ? { shown: data.cards.length, total: data.totalFound }
            : null,
        );
      }
    } catch {
      reportAnkiError(
        "Could not read the selected Anki file.",
        "Try again or export notes from Anki as a tab-separated .tsv file.",
      );
    } finally {
      setAnkiParsing(false);
    }
  }

  function updateAnkiRow(id: string, patch: Partial<MatchedImportRow>) {
    setAnkiRows((prev) =>
      prev ? prev.map((r) => (r.id === id ? { ...r, ...patch } : r)) : prev,
    );
  }

  function toggleAllAnkiRows(selected: boolean) {
    setAnkiRows((prev) =>
      prev
        ? prev.map((r) =>
            ankiRowStatus[r.id]?.state === "saved" ? r : { ...r, selected },
          )
        : prev,
    );
  }

  async function submitAnkiImport(onlyFailed = false) {
    if (!ankiRows || ankiSaving) return;
    const targets = ankiRows.filter((r) => {
      if (!r.selected) return false;
      if (r.conceptId === null && !r.notListedSubject) return false;
      const st = ankiRowStatus[r.id]?.state;
      if (st === "saved") return false;
      return onlyFailed ? st === "failed" : true;
    });
    if (targets.length === 0) return;

    setAnkiSaving(true);
    setAnkiError(null);

    let importGtId = ankiGtId;
    if (!importGtId) {
      const gtRes = await act.logGtAction({
        platform: "Anki",
        name: ankiDeckName.slice(0, 80) || "Anki import",
        takenOn: todayLocal(),
        nextOn: null,
        answered: null,
        flagged: null,
        requestKey: ankiBatchKey,
      });
      if (!gtRes.ok) {
        setAnkiSaving(false);
        reportAnkiError(
          gtRes.message,
          "Try again once your session is active.",
        );
        return;
      }
      importGtId = gtRes.data;
      setAnkiGtId(importGtId);
    }

    const nextStatus: Record<
      string,
      { state: RowSaveState; error?: string | null }
    > = { ...ankiRowStatus };
    for (const row of targets) {
      nextStatus[row.id] = { state: "saving" };
    }
    setAnkiRowStatus(nextStatus);

    const batchInputs: BatchEntryInput[] = targets.map((row) => ({
      id: row.id,
      requestKey: row.requestKey,
      gtId: importGtId,
      conceptId: row.conceptId,
      notListedSubject: row.conceptId ? null : row.notListedSubject,
      questionNo: null,
      keyDisputed: false,
    }));

    const settled = await submitBatchEntries(batchInputs, act.addEntryAction, {
      concurrency: 3,
      onRowSettled: (res) => {
        setAnkiRowStatus((prev) => ({
          ...prev,
          [res.id]: { state: res.ok ? "saved" : "failed", error: res.error },
        }));
      },
    });

    setAnkiSaving(false);
    const failed = settled.filter((r) => !r.ok).length;
    const saved = settled.filter((r) => r.ok).length;
    if (failed === 0) {
      setAnkiRows(null);
      setAnkiTruncated(null);
      setAnkiRowStatus({});
      const msg = `Imported ${saved} ${saved === 1 ? "trap" : "traps"} from "${ankiDeckName}" into Recall.`;
      setAnkiDoneNotice(msg);
      announcePolite(msg);
    }
  }

  function renderAnkiImportPanel() {
    return (
      <section
        className="rd-bulk-panel rd-log-anki-panel"
        aria-label="Anki deck import"
      >
        {ankiRows === null ? (
          <>
            <p className="ui-small student-muted rd-bulk-copy">
              Upload a legacy Anki deck (.apkg, up to 10 MB) or tab-separated
              notes (.tsv / .txt, up to 1 MB). HTML is stripped and nothing is
              saved until you confirm.
            </p>
            <div className="rd-bulk-upload-row">
              <FileUploadButton
                inputId="anki-import-file"
                accept=".apkg,.tsv,.txt,text/tab-separated-values,text/plain"
                variant="secondary"
                loading={ankiParsing}
                onFileSelect={handleAnkiFile}
              >
                {ankiParsing
                  ? "Reading Anki deck…"
                  : "Choose .apkg or .tsv file"}
              </FileUploadButton>
            </div>
            {ankiDoneNotice ? (
              <p className="student-notice">
                {ankiDoneNotice} <Link href="/traps">View traps</Link>
              </p>
            ) : null}
            {ankiError ? (
              <div className="rd-bulk-review__alert">
                <p className="student-error rd-bulk-copy">{ankiError.error}</p>
                <p className="ui-small student-muted rd-bulk-copy">
                  {ankiError.recovery}
                </p>
              </div>
            ) : null}
          </>
        ) : (
          <BulkImportReview
            rows={ankiRows}
            subjects={subjects}
            mode="anki"
            saving={ankiSaving}
            truncatedInfo={ankiTruncated}
            rowStatus={ankiRowStatus}
            confirmLabel={`Import ${ankiRows.filter((r) => r.selected && (r.conceptId !== null || r.notListedSubject !== null)).length} traps`}
            onChangeRow={updateAnkiRow}
            onToggleAll={toggleAllAnkiRows}
            onConfirm={() => void submitAnkiImport(false)}
            onRetryFailed={() => void submitAnkiImport(true)}
            onCancel={() => {
              setAnkiRows(null);
              setAnkiRowStatus({});
              setAnkiTruncated(null);
              setAnkiGtId(null);
            }}
          />
        )}
      </section>
    );
  }

  async function remove(entry: Entry) {
    if (entry.serverId) {
      const r = await act.removeEntryAction(entry.serverId);
      if (!r.ok) {
        setNotice(r.message);
        announceAssertive(r.message);
        return;
      }
    }
    setEntries((list) => list.filter((e) => e.key !== entry.key));
  }

  function finish() {
    if (!gtId || entries.length === 0 || savingNow || unsaved > 0) return;
    setReady(false);
    window.localStorage.removeItem(DRAFT_KEY);
    router.push(`/receipt/${gtId}`);
  }

  const savedTrapCount = entries.filter((e) => e.status === "saved").length;
  const unsaved = entries.filter((e) => e.status === "failed").length;
  const savingNow = entries.some((e) => e.status === "saving");

  function requestDiscard() {
    if (discarding || savingNow) return;
    setDiscardError(null);
    if (savedTrapCount > 0) {
      setConfirmDiscardOpen(true);
      return;
    }
    void executeDiscard();
  }

  async function executeDiscard() {
    if (discarding) return;
    setDiscarding(true);
    setDiscardError(null);
    setError(null);
    if (gtId) {
      const r = await act.deleteGtAction(gtId);
      if (!r.ok) {
        setDiscarding(false);
        setDiscardError(r.message);
        announceAssertive(r.message);
        return;
      }
    }
    if (!preview) window.localStorage.removeItem(DRAFT_KEY);
    const lastPlatform = preview
      ? ""
      : (window.localStorage.getItem(LAST_PLATFORM_KEY) ?? "");
    gtKey.current = null;
    setGtId(null);
    setEntries([]);
    setStep("details");
    setOtherPlatform(false);
    setForm({ ...EMPTY_FORM, platform: lastPlatform, takenOn: todayLocal() });
    setStartedAt(Date.now());
    setRestoredFromDraft(false);
    setNotice(null);
    setError(null);
    setDiscardError(null);
    setFieldErrors({});
    setQuery("");
    setActiveId(null);
    setListDismissed(false);
    setQuestionNo("");
    setKeyDisputed(false);
    setShowNotListed(false);
    setNotListedSubject("");
    setInputMode("single");
    setBulkText("");
    setBulkRows(null);
    setBulkError(null);
    setBulkTruncated(null);
    setBulkRowStatus({});
    setConfirmDiscardOpen(false);
    setDiscarding(false);
    announcePolite("Draft discarded.");
  }

  const discardSheet = confirmDiscardOpen ? (
    <Sheet
      open
      onClose={() => {
        if (!discarding) setConfirmDiscardOpen(false);
      }}
      title="Discard this draft?"
    >
      <div className="rd-confirm-body">
        <p className="ui-small student-muted">
          This permanently deletes {form.name.trim() || "this test"} and its{" "}
          {plural(savedTrapCount, "logged trap", "logged traps")} from your
          history.
        </p>
        {discardError ? (
          <p className="student-error" role="alert">
            {discardError}
          </p>
        ) : null}
        <div className="rd-confirm-actions">
          <Button
            variant="secondary"
            disabled={discarding}
            onClick={(e) => {
              const dialog = e.currentTarget.closest("dialog");
              if (dialog?.open) dialog.close();
              else setConfirmDiscardOpen(false);
            }}
          >
            Keep draft
          </Button>
          <Button
            variant="danger-ghost"
            loading={discarding}
            onClick={() => void executeDiscard()}
          >
            Discard draft
          </Button>
        </div>
      </div>
    </Sheet>
  ) : null;
  const lastEntry = entries[entries.length - 1];
  const moreSummary = [
    questionNo.trim() ? `question ${questionNo.trim()}` : null,
    keyDisputed ? "key looks wrong" : null,
  ]
    .filter(Boolean)
    .join(", ");
  const moreLabel = moreSummary
    ? `Question no. and key flag: ${moreSummary}`
    : "Question no. and key flag";

  const today = ready ? todayLocal() : "";
  const dateSummary = formatDateSummary(form.takenOn, today);
  const scoreSummary =
    form.answered.trim() || form.flagged.trim()
      ? [
          form.answered.trim() ? `${form.answered.trim()} ans` : null,
          form.flagged.trim() ? `${form.flagged.trim()} flagged` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "Optional";

  if (step === "details") {
    return (
      <div className="rd-log-form">
        <div className="rd-log-head">
          <h1 className="rd-h1" style={{ whiteSpace: "nowrap" }}>
            Log a miss
          </h1>
          {detailsMode === "gt" ? (
            <span className="rd-meta rd-num rd-log-step">Step 1 of 2</span>
          ) : null}
        </div>
        {detailsMode === "gt" ? (
          <div className="rd-log-bar" aria-hidden="true">
            <span className="rd-log-bar__seg rd-log-bar__seg--done" />
            <span className="rd-log-bar__seg" />
          </div>
        ) : null}

        <SegmentedTabs
          mode="tablist"
          size="compact"
          label="Log source"
          className="rd-log-source-tabs"
          value={detailsMode}
          onChange={setDetailsMode}
          items={[
            {
              id: "gt",
              label: "Grand test",
              tabId: "log-source-tab-gt",
              controls: "log-source-panel",
            },
            {
              id: "anki",
              label: "Anki deck",
              tabId: "log-source-tab-anki",
              controls: "log-source-panel",
            },
          ]}
        />

        {detailsMode === "anki" ? (
          <div
            id="log-source-panel"
            role="tabpanel"
            aria-labelledby="log-source-tab-anki"
          >
            {renderAnkiImportPanel()}
          </div>
        ) : (
          <div
            id="log-source-panel"
            role="tabpanel"
            aria-labelledby="log-source-tab-gt"
          >
            <form onSubmit={(e) => void startLogging(e)} noValidate>
              {tipSlot ? <div className="rd-log-tip">{tipSlot}</div> : null}

              {restoredFromDraft ? (
                <div className="rd-log-restored">
                  <p className="rd-log-restored__text">
                    Continuing your GT log from {formatDraftTime(startedAt)}.
                  </p>
                  <Button
                    variant="danger-ghost"
                    className="rd-log-summary__btn"
                    disabled={savingNow}
                    loading={discarding && !confirmDiscardOpen}
                    onClick={requestDiscard}
                  >
                    Discard draft
                  </Button>
                </div>
              ) : null}
              {discardError && !confirmDiscardOpen ? (
                <p className="student-error rd-log-alert" role="alert">
                  {discardError}
                </p>
              ) : null}

              <p className="rd-log-label" id="which-test-label">
                Which test?
                <span className="ui-field__req" aria-hidden="true">
                  {" "}
                  *
                </span>
              </p>
              <RadioGroup
                options={PLATFORMS}
                value={
                  showCustomPlatform
                    ? "Other"
                    : (PLATFORMS as readonly string[]).includes(form.platform)
                      ? (form.platform as (typeof PLATFORMS)[number])
                      : null
                }
                onChange={(p) => {
                  setOtherPlatform(p === "Other");
                  setField("platform", p === "Other" ? "" : p);
                  if (!form.name.trim() && p !== "Other") {
                    setField("name", `${p} GT`);
                  }
                }}
                aria-labelledby="which-test-label"
                aria-required
                aria-invalid={
                  !showCustomPlatform && Boolean(fieldErrors.platform)
                    ? true
                    : undefined
                }
                aria-describedby={
                  !showCustomPlatform && fieldErrors.platform
                    ? "log-platform-error"
                    : undefined
                }
                className="rd-log-platforms"
              >
                {({ option: p, index: idx, checked: active, optionProps }) => (
                  <button
                    key={p}
                    type="button"
                    {...optionProps}
                    ref={(node) => {
                      optionProps.ref(node);
                      if (idx === 0) firstPlatformRadioRef.current = node;
                    }}
                    className={`rd-log-platform${active ? " rd-log-platform--on" : ""}`}
                  >
                    {p}
                  </button>
                )}
              </RadioGroup>
              {!showCustomPlatform && fieldErrors.platform ? (
                <p
                  id="log-platform-error"
                  className="ui-field__error"
                  style={{ marginTop: 6 }}
                >
                  {fieldErrors.platform}
                </p>
              ) : null}

              {showCustomPlatform ? (
                <div className="rd-log-field-wrap">
                  <TextField
                    id="log-platform-name"
                    label="Platform name"
                    name="platform"
                    required
                    autoComplete="off"
                    value={form.platform === "Other" ? "" : form.platform}
                    onChange={(e) => setField("platform", e.target.value)}
                    hint="Where you sat the test."
                    error={fieldErrors.platform}
                  />
                </div>
              ) : null}

              <div className="rd-log-field-wrap">
                <TextField
                  id="log-test-name"
                  label="Test name"
                  name="gtName"
                  required
                  autoComplete="off"
                  placeholder="e.g. GT 14 or Mini Test 3"
                  value={form.name}
                  onChange={(e) => setField("name", e.target.value)}
                  error={fieldErrors.name}
                />
              </div>

              <div className="rd-card rd-log-card">
                <button
                  type="button"
                  className="rd-log-row"
                  aria-expanded={dateOpen}
                  onClick={() => setDateOpen((v) => !v)}
                >
                  <span className="rd-log-row__key">Date</span>
                  <span className="rd-log-row__val">{dateSummary}</span>
                  <Chevron open={dateOpen} />
                </button>
                {dateOpen ? (
                  <div className="rd-log-row__body">
                    <DateField
                      id="log-taken-on"
                      label="Date taken"
                      name="takenOn"
                      required
                      value={form.takenOn}
                      onChange={(e) => setField("takenOn", e.target.value)}
                      error={fieldErrors.takenOn}
                    />
                    <DateField
                      id="log-next-on"
                      label="Next GT date (optional)"
                      name="nextOn"
                      value={form.nextOn}
                      onChange={(e) => setField("nextOn", e.target.value)}
                      error={fieldErrors.nextOn}
                    />
                  </div>
                ) : null}

                <button
                  type="button"
                  className="rd-log-row rd-log-row--rule"
                  aria-expanded={scoreOpen}
                  onClick={() => setScoreOpen((v) => !v)}
                >
                  <span className="rd-log-row__key">Score</span>
                  <span className="rd-log-row__val">{scoreSummary}</span>
                  <Chevron open={scoreOpen} />
                </button>
                {scoreOpen ? (
                  <div className="rd-log-row__body">
                    <NumberField
                      id="log-answered"
                      label="Questions answered (optional)"
                      name="answered"
                      min={0}
                      max={300}
                      value={form.answered}
                      onChange={(e) => setField("answered", e.target.value)}
                      hint="From your result screen. Used only for your unflagged-miss rate."
                      error={
                        fieldErrors.answered ??
                        (optionalCount(form.answered) === undefined
                          ? "Enter a whole number from 0 to 300."
                          : undefined)
                      }
                    />
                    <NumberField
                      id="log-flagged"
                      label="Flagged for review (optional)"
                      name="flagged"
                      min={0}
                      max={300}
                      value={form.flagged}
                      onChange={(e) => setField("flagged", e.target.value)}
                      error={
                        fieldErrors.flagged ??
                        (optionalCount(form.flagged) === undefined
                          ? "Enter a whole number from 0 to 300."
                          : undefined)
                      }
                    />
                  </div>
                ) : null}
              </div>

              {error ? (
                <p className="student-error" style={{ marginTop: 12 }}>
                  {error}
                </p>
              ) : null}

              <div className="rd-log-sticky">
                <Button
                  type="submit"
                  size="lg"
                  className="student-cta"
                  disabled={!ready}
                  loading={busy}
                >
                  {gtId
                    ? "Save details and continue"
                    : "Next: mark the questions you missed"}
                </Button>
              </div>
            </form>
          </div>
        )}
        {discardSheet}
      </div>
    );
  }

  return (
    <>
      <div className="student-stack">
        <div>
          <div className="rd-log-head">
            <h1 className="rd-h1" style={{ whiteSpace: "nowrap" }}>
              Log a miss
            </h1>
            <span className="rd-meta rd-num rd-log-step">Step 2 of 2</span>
          </div>
          <div className="rd-log-bar" aria-hidden="true">
            <span className="rd-log-bar__seg rd-log-bar__seg--done" />
            <span className="rd-log-bar__seg rd-log-bar__seg--done" />
          </div>
          <section className="rd-log-summary" aria-label="Test details">
            <div className="rd-log-summary__main">
              <h2 className="rd-log-summary__title">{form.name}</h2>
              <p className="rd-log-summary__meta">
                {form.platform} · {dateSummary}
              </p>
            </div>
            <div className="rd-log-summary__actions">
              <Button
                variant="secondary"
                className="rd-log-summary__btn"
                disabled={discarding}
                onClick={() => {
                  setError(null);
                  setDiscardError(null);
                  setFieldErrors({});
                  setStep("details");
                }}
              >
                <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
                <span>Edit details</span>
              </Button>
              <Button
                variant="danger-ghost"
                className="rd-log-summary__btn"
                disabled={savingNow}
                loading={discarding && !confirmDiscardOpen}
                onClick={requestDiscard}
              >
                Discard draft
              </Button>
            </div>
          </section>
        </div>

        {restoredFromDraft ? (
          <div className="rd-log-restored">
            <p className="rd-log-restored__text">
              Continuing your GT log from {formatDraftTime(startedAt)}.
            </p>
            <Button
              variant="danger-ghost"
              className="rd-log-summary__btn"
              disabled={savingNow}
              loading={discarding && !confirmDiscardOpen}
              onClick={requestDiscard}
            >
              Discard draft
            </Button>
          </div>
        ) : null}
        {discardError && !confirmDiscardOpen ? (
          <p className="student-error" role="alert">
            {discardError}
          </p>
        ) : null}

        <p>Add each answer you got wrong without flagging it.</p>
        {notice ? <p className="student-notice">{notice}</p> : null}

        <SegmentedTabs
          mode="tablist"
          label="Entry method"
          value={inputMode}
          onChange={setInputMode}
          items={[
            {
              id: "single",
              label: "One by one",
              tabId: "log-mode-tab-single",
              controls: "log-mode-panel-single",
            },
            {
              id: "bulk",
              label: "Bulk import",
              tabId: "log-mode-tab-bulk",
              controls: "log-mode-panel-bulk",
            },
            {
              id: "anki",
              label: "Anki deck",
              tabId: "log-mode-tab-anki",
              controls: "log-mode-panel-anki",
            },
          ]}
        />

        {inputMode === "anki" ? (
          <div
            id="log-mode-panel-anki"
            role="tabpanel"
            aria-labelledby="log-mode-tab-anki"
          >
            {renderAnkiImportPanel()}
          </div>
        ) : inputMode === "bulk" ? (
          <section
            id="log-mode-panel-bulk"
            role="tabpanel"
            aria-labelledby="log-mode-tab-bulk"
            className="rd-bulk-panel"
          >
            {bulkRows === null ? (
              <>
                <p className="ui-small student-muted" style={{ margin: 0 }}>
                  Paste one missed topic per line or upload a CSV (optional
                  columns: question no., subject, disputed key). Up to{" "}
                  {remainingSlots} {remainingSlots === 1 ? "row" : "rows"} left
                  on this test.
                </p>

                <div className="rd-bulk-upload-row">
                  <FileUploadButton
                    inputId="gt-bulk-csv"
                    accept=".csv,text/csv,text/plain"
                    variant="secondary"
                    disabled={bulkMatching || remainingSlots === 0}
                    onFileSelect={handleBulkCsvFile}
                  >
                    Upload CSV (max 1 MB)
                  </FileUploadButton>
                </div>

                <label className="rd-bulk-field" htmlFor="gt-bulk-textarea">
                  <span className="rd-log-label" style={{ marginTop: 0 }}>
                    Topics or CSV rows
                  </span>
                  <textarea
                    id="gt-bulk-textarea"
                    rows={6}
                    className="rd-bulk-textarea"
                    placeholder={
                      "Wenckebach block\nPheochromocytoma, 42, Medicine\nNephrotic syndrome, 88, Pathology, true"
                    }
                    value={bulkText}
                    onChange={(e) => {
                      setBulkText(e.target.value);
                      if (bulkError) setBulkError(null);
                    }}
                  />
                </label>

                {bulkError ? (
                  <div className="rd-bulk-review__alert" role="alert">
                    <p className="student-error" style={{ margin: 0 }}>
                      {bulkError.error}
                    </p>
                    <p className="ui-small student-muted" style={{ margin: 0 }}>
                      {bulkError.recovery}
                    </p>
                  </div>
                ) : null}

                <Button
                  type="button"
                  size="lg"
                  className="student-cta"
                  disabled={
                    !bulkText.trim() || bulkMatching || remainingSlots === 0
                  }
                  loading={bulkMatching}
                  onClick={() => void matchBulkSource(bulkText, "auto")}
                >
                  Match concepts
                </Button>
              </>
            ) : (
              <BulkImportReview
                rows={bulkRows}
                subjects={subjects}
                mode="gt"
                saving={bulkSubmitting}
                truncatedInfo={bulkTruncated}
                rowStatus={bulkRowStatus}
                onChangeRow={updateBulkRow}
                onToggleAll={toggleAllBulkRows}
                onConfirm={() => void submitBulkRows(false)}
                onRetryFailed={() => void submitBulkRows(true)}
                onCancel={() => {
                  setBulkRows(null);
                  setBulkRowStatus({});
                  setBulkTruncated(null);
                }}
              />
            )}
          </section>
        ) : (
          <div
            id="log-mode-panel-single"
            role="tabpanel"
            aria-labelledby="log-mode-tab-single"
            className="student-stack"
          >
            <TextField
              id="concept-search"
              label="Concept"
              role="combobox"
              aria-expanded={listOpen}
              aria-controls={listOpen ? "concept-results" : undefined}
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 ? `concept-option-${activeIndex}` : undefined
              }
              inputMode="search"
              autoComplete="off"
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveId(null);
                setListDismissed(false);
              }}
              onKeyDown={onSearchKeyDown}
              hint={
                indexFailed
                  ? "The main topic list did not load. You can still search available topics or log by subject."
                  : lookupReleased && released?.term === term && released.failed
                    ? "Extra topic lookup is unavailable. You can still use the main topic list or log by subject."
                    : "A listed name does not guarantee practice content."
              }
            />

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              {entries.length > 0 ? (
                <TrapTallyBadge count={entries.length} />
              ) : null}
              <p
                className="ui-small student-muted student-count"
                role="status"
                style={{ margin: 0 }}
              >
                {entries.length === 0
                  ? "No traps added yet."
                  : `${plural(entries.length, "trap added", "traps added")}${lastEntry ? ` · last: ${lastEntry.title}` : ""}`}
              </p>
            </div>

            {listOpen ? (
              <ul
                id="concept-results"
                role="listbox"
                aria-label="Search results"
                className="student-results"
              >
                {results.map((c, i) => (
                  <li
                    key={c.id}
                    id={`concept-option-${i}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    data-active={i === activeIndex ? "true" : undefined}
                    className="student-result"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addConcept(c)}
                  >
                    <span className="student-result__title">{c.t}</span>
                    <Tag>{c.s}</Tag>
                  </li>
                ))}
              </ul>
            ) : null}

            {noMatch ? (
              <section className="student-notlisted" aria-label="Not listed">
                {showNotListed ? (
                  <>
                    <SelectField
                      label="Subject"
                      value={notListedSubject}
                      onChange={(e) => setNotListedSubject(e.target.value)}
                    >
                      <option value="">Choose a subject</option>
                      {subjects.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </SelectField>
                    <Button
                      size="lg"
                      className="student-cta"
                      disabled={notListedSubject === ""}
                      onClick={addNotListed}
                    >
                      Add “{query.trim()}”
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    size="lg"
                    className="student-cta"
                    onClick={() => setShowNotListed(true)}
                  >
                    Not listed? Add by subject
                  </Button>
                )}
              </section>
            ) : null}

            <details className="student-more">
              <summary>{moreLabel}</summary>
              <div className="student-more__body">
                <TextField
                  label="Question no."
                  maxLength={12}
                  autoComplete="off"
                  value={questionNo}
                  onChange={(e) => setQuestionNo(e.target.value)}
                  hint="Applies to the next trap you add."
                />
                <div>
                  <Chip
                    selected={keyDisputed}
                    onClick={() => setKeyDisputed((v) => !v)}
                  >
                    Key looks wrong
                  </Chip>
                  <p className="ui-small student-muted student-more__hint">
                    Kept out of your study queue.
                  </p>
                </div>
              </div>
            </details>
          </div>
        )}

        <section aria-label="Added traps" className="student-section">
          {entries.length > 0 ? (
            <ol className="student-entries">
              {entries.map((e) => (
                <li key={e.key} className="student-entry">
                  <div className="student-entry__main">
                    <p
                      className="student-entry__title"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <EntryStatusGlyph
                        status={
                          e.keyDisputed && e.status === "saved"
                            ? "keyDisputed"
                            : e.status
                        }
                        size={15}
                      />
                      <span>{e.title}</span>
                    </p>
                    <p className="ui-small student-muted">
                      {e.subject}
                      {e.questionNo ? ` · Q ${e.questionNo}` : ""}
                      {e.keyDisputed ? " · key looks wrong" : ""}
                    </p>
                  </div>
                  <div className="student-entry__actions">
                    {e.status === "saving" ? (
                      <span className="ui-small student-muted">Saving…</span>
                    ) : null}
                    {e.status === "failed" ? (
                      <>
                        <span className="ui-small student-error">
                          Not saved.
                        </span>
                        <Button
                          variant="secondary"
                          onClick={() => void retry(e)}
                        >
                          Retry
                        </Button>
                      </>
                    ) : null}
                    {e.status !== "saving" ? (
                      <Button variant="ghost" onClick={() => void remove(e)}>
                        Remove<span className="sr-only"> {e.title}</span>
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      </div>

      {!(
        (inputMode === "bulk" && bulkRows !== null) ||
        (inputMode === "anki" && ankiRows !== null)
      ) ? (
        <div className="student-sticky">
          {unsaved > 0 ? (
            <p className="student-error" role="alert">
              Retry the {unsaved} unsaved {unsaved === 1 ? "trap" : "traps"}{" "}
              before you finish.
            </p>
          ) : null}
          {entries.length === 0 ? (
            <p className="rd-log-done-hint">
              Add at least one trap to finish, or discard this draft above.
            </p>
          ) : null}
          <Button
            size="lg"
            className="student-cta"
            disabled={
              entries.length === 0 || savingNow || unsaved > 0 || discarding
            }
            onClick={finish}
          >
            Done
          </Button>
        </div>
      ) : null}
      {discardSheet}
    </>
  );
}
