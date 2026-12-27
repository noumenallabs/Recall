"use client";

import conceptCatalog from "../../lib/concept-catalog-current.json";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { searchConcepts } from "../../lib/concept-search";
import type { ConceptEntry } from "../../lib/concept-search";
import type { BankQuestionMatch, BankSubject } from "../../lib/traps";
import { practiceHref } from "../../lib/bank-links";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { useAnnouncer } from "../ui/LiveRegion";
import { SubjectMark } from "../ui/SubjectMark";
import type { StudentActions } from "./actions";
import { useStudentActions } from "./actions-context";
import { Chevron } from "./Chevron";

export type BankChipFilter = "all" | "fix" | "started" | "new";
type SearchStatus = "idle" | "loading" | "ready" | "error";

const QUESTION_SEARCH_DEBOUNCE_MS = 250;
const n = (x: number) => x.toLocaleString("en-IN");

let conceptIndexPromise: Promise<ConceptEntry[]> | null = null;
function loadConceptIndex(): Promise<ConceptEntry[]> {
  conceptIndexPromise ??= fetch(conceptCatalog.href)
    .then((res) => {
      if (!res.ok) throw new Error("concept index");
      return res.json() as Promise<{ concepts: ConceptEntry[] }>;
    })
    .then((json) => json.concepts)
    .catch((err: unknown) => {
      conceptIndexPromise = null;
      throw err;
    });
  return conceptIndexPromise;
}

export function BankFilterList({
  subjects,
  total,
  initialFilter = "all",
  actions,
}: {
  subjects: BankSubject[];
  total: number;
  initialFilter?: BankChipFilter;
  actions?: Partial<Pick<StudentActions, "searchBankQuestionsAction">>;
}) {
  const { actions: ctxActions } = useStudentActions();
  const searchBankQuestions =
    actions?.searchBankQuestionsAction ?? ctxActions.searchBankQuestionsAction;
  const { announcePolite } = useAnnouncer();
  const [filter, setFilter] = useState<BankChipFilter>(initialFilter);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<ConceptEntry[] | null>(null);
  const [indexStatus, setIndexStatus] = useState<SearchStatus>("idle");
  const [questionMatches, setQuestionMatches] = useState<BankQuestionMatch[]>(
    [],
  );
  const [questionStatus, setQuestionStatus] = useState<SearchStatus>("idle");
  const [questionRetry, setQuestionRetry] = useState(0);
  const mountedRef = useRef(true);
  const hasInteractedRef = useRef(false);
  const announceModeRef = useRef<"immediate" | "debounced">("debounced");
  const questionSeqRef = useRef(0);

  const term = query.trim();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const requestConceptIndex = useCallback(() => {
    if (indexStatus === "loading" || indexStatus === "ready") return;
    setIndexStatus("loading");
    loadConceptIndex()
      .then((list) => {
        if (!mountedRef.current) return;
        setIndex(list);
        setIndexStatus("ready");
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setIndexStatus("error");
      });
  }, [indexStatus]);

  // Lazy-load the concept index on first search interaction.
  useEffect(() => {
    if (term.length < 2 || indexStatus !== "idle") return;
    requestConceptIndex();
  }, [term.length, indexStatus, requestConceptIndex]);

  const retryQuestionSearch = useCallback(() => {
    setQuestionRetry((count) => count + 1);
  }, []);

  // Debounced server-backed question stem search when the query has at least 3 characters.
  useEffect(() => {
    const seq = ++questionSeqRef.current;
    if (term.length < 3) {
      setQuestionMatches([]);
      setQuestionStatus("idle");
      return;
    }
    setQuestionStatus("loading");
    const timer = setTimeout(() => {
      searchBankQuestions(term, 8)
        .then((res) => {
          if (!mountedRef.current || questionSeqRef.current !== seq) return;
          if (res.ok) {
            setQuestionMatches(res.data);
            setQuestionStatus("ready");
          } else {
            setQuestionMatches([]);
            setQuestionStatus("error");
          }
        })
        .catch(() => {
          if (!mountedRef.current || questionSeqRef.current !== seq) return;
          setQuestionMatches([]);
          setQuestionStatus("error");
        });
    }, QUESTION_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term, questionRetry, searchBankQuestions]);

  function selectFilter(next: BankChipFilter) {
    hasInteractedRef.current = true;
    announceModeRef.current = "immediate";
    setFilter(next);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next === "all") {
      url.searchParams.delete("f");
    } else {
      url.searchParams.set("f", next);
    }
    window.history.replaceState(null, "", url.toString());
  }

  const counts = useMemo(() => {
    let fix = 0;
    let started = 0;
    let unseen = 0;
    for (const s of subjects) {
      if (s.wrong > 0) fix += 1;
      if (s.answered > 0) started += 1;
      if (s.answered === 0) unseen += 1;
    }
    return { all: subjects.length, fix, started, new: unseen };
  }, [subjects]);

  // Sort: To fix first, then Started, then New, preserving existing order within each group.
  const orderedSubjects = useMemo(() => {
    const fix: BankSubject[] = [];
    const started: BankSubject[] = [];
    const unseen: BankSubject[] = [];
    for (const s of subjects) {
      if (s.wrong > 0) fix.push(s);
      else if (s.answered > 0) started.push(s);
      else unseen.push(s);
    }
    return [...fix, ...started, ...unseen];
  }, [subjects]);

  const visibleSubjects = useMemo(() => {
    let list = orderedSubjects;
    if (filter === "fix") list = list.filter((s) => s.wrong > 0);
    else if (filter === "started") list = list.filter((s) => s.answered > 0);
    else if (filter === "new") list = list.filter((s) => s.answered === 0);

    if (term.length > 0) {
      const lower = term.toLowerCase();
      list = list.filter((s) => s.subject.toLowerCase().includes(lower));
    }
    return list;
  }, [orderedSubjects, filter, term]);

  const conceptMatches = useMemo(() => {
    if (term.length < 2 || !index) return [];
    return searchConcepts(index, term, 8);
  }, [index, term]);

  useEffect(() => {
    if (!hasInteractedRef.current) return;
    const subjectCount = visibleSubjects.length;
    const conceptCount = conceptMatches.length;
    const questionCount = questionMatches.length;
    const conceptsLoading = term.length >= 2 && indexStatus === "loading";
    const questionsLoading = term.length >= 3 && questionStatus === "loading";
    const conceptsError = term.length >= 2 && indexStatus === "error";
    const questionsError = term.length >= 3 && questionStatus === "error";

    let message: string;
    if (subjectCount === 0) {
      if (term) {
        if (conceptCount > 0 || questionCount > 0) {
          const matchedParts: string[] = [];
          if (conceptCount > 0) {
            matchedParts.push(
              `${conceptCount} matching ${conceptCount === 1 ? "concept" : "concepts"}`,
            );
          }
          if (questionCount > 0) {
            matchedParts.push(
              `${questionCount} matching ${questionCount === 1 ? "question" : "questions"}`,
            );
          }
          message = `${matchedParts.join(" and ")}. No subjects match “${term}”.`;
        } else if (conceptsLoading) {
          message = "Searching concepts…";
        } else if (questionsLoading) {
          message = "Searching questions…";
        } else if (conceptsError && questionsError) {
          message = `No subjects match “${term}”. Could not load concept or question search.`;
        } else if (conceptsError) {
          message = `No subjects match “${term}”. Could not load concept search.`;
        } else if (questionsError) {
          message = `No subjects match “${term}”. Could not search questions.`;
        } else {
          message = `No subjects, concepts, or questions match “${term}”.`;
        }
      } else {
        message = "No subjects in this filter yet.";
      }
    } else if (term && (conceptCount > 0 || questionCount > 0)) {
      const parts = [
        `${subjectCount} ${subjectCount === 1 ? "subject" : "subjects"}`,
      ];
      if (conceptCount > 0)
        parts.push(
          `${conceptCount} ${conceptCount === 1 ? "concept" : "concepts"}`,
        );
      if (questionCount > 0)
        parts.push(
          `${questionCount} ${questionCount === 1 ? "question" : "questions"}`,
        );
      message =
        parts.length === 2
          ? `${parts[0]} and ${parts[1]} shown.`
          : `${parts[0]}, ${parts[1]}, and ${parts[2]} shown.`;
    } else {
      message = `${subjectCount} ${subjectCount === 1 ? "subject" : "subjects"} shown.`;
    }
    const debounceMs = announceModeRef.current === "debounced" ? 300 : 0;
    announcePolite(message, debounceMs);
  }, [
    visibleSubjects.length,
    conceptMatches.length,
    questionMatches.length,
    filter,
    term,
    indexStatus,
    questionStatus,
    announcePolite,
  ]);

  const chips: { id: BankChipFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "fix", label: "To fix", count: counts.fix },
    { id: "started", label: "Started", count: counts.started },
    { id: "new", label: "New", count: counts.new },
  ];

  return (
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
          value={query}
          onChange={(e) => {
            hasInteractedRef.current = true;
            announceModeRef.current = "debounced";
            setQuery(e.target.value);
          }}
          onFocus={() => {
            if (indexStatus === "idle") requestConceptIndex();
          }}
          placeholder={`Search ${n(total)} questions or a concept`}
          aria-label="Search questions or a concept"
          autoComplete="off"
        />
        {query ? (
          <button
            type="button"
            className="rd-bank-search__clear"
            onClick={() => {
              hasInteractedRef.current = true;
              announceModeRef.current = "immediate";
              setQuery("");
            }}
            aria-label="Clear search"
          >
            ×
          </button>
        ) : null}
      </div>

      {term.length >= 2 && indexStatus === "error" ? (
        <div className="rd-bank-concepts-error" role="alert">
          <p className="student-error ui-small">
            Could not load concept search. Check your connection and try again.
          </p>
          <Button variant="secondary" onClick={requestConceptIndex}>
            Retry
          </Button>
        </div>
      ) : null}

      {conceptMatches.length > 0 ? (
        <section className="rd-bank-concepts" aria-label="Matching concepts">
          <p className="rd-caps rd-bank-concepts__label">CONCEPTS</p>
          <ul className="rd-bank-concepts__list">
            {conceptMatches.map((c) => (
              <li key={c.id}>
                <Link
                  href={practiceHref({ subject: c.s, concept: c.id }, "all")}
                  className="rd-bank-concept-row"
                >
                  <span className="rd-bank-concept-row__title">{c.t}</span>
                  <span className="rd-pill">{c.s}</span>
                  <Chevron />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {term.length >= 3 && questionStatus === "error" ? (
        <div className="rd-bank-concepts-error" role="alert">
          <p className="student-error ui-small">
            Could not search questions. Check your connection and try again.
          </p>
          <Button variant="secondary" onClick={retryQuestionSearch}>
            Retry
          </Button>
        </div>
      ) : null}

      {questionMatches.length > 0 ? (
        <section
          className="rd-bank-concepts rd-bank-questions"
          aria-label="Matching questions"
        >
          <p className="rd-caps rd-bank-concepts__label">QUESTIONS</p>
          <ul className="rd-bank-concepts__list">
            {questionMatches.map((q) => (
              <li key={q.itemId}>
                <Link
                  href={practiceHref(
                    { subject: q.subject, concept: q.conceptId },
                    "all",
                  )}
                  className="rd-bank-concept-row rd-bank-question-row"
                >
                  <span className="rd-bank-question-row__body">
                    <span className="rd-bank-question-row__stem">
                      {q.stemPreview}
                    </span>
                    <span className="rd-bank-question-row__meta">
                      <span className="rd-pill">{q.subject}</span>
                      <span className="rd-meta rd-bank-question-row__concept">
                        {q.title}
                      </span>
                    </span>
                  </span>
                  <Chevron />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="rd-bank-chips" role="group" aria-label="Filter subjects">
        {chips.map((c) => {
          const active = filter === c.id;
          return (
            <Chip
              key={c.id}
              size="compact"
              showCheck={false}
              selected={active}
              count={c.count}
              onClick={() => selectFilter(c.id)}
            >
              {c.label}
            </Chip>
          );
        })}
      </div>

      {visibleSubjects.length === 0 ? (
        term && (conceptMatches.length > 0 || questionMatches.length > 0) ? (
          <p className="rd-meta rd-bank-empty">
            No subjects match that name. Tap a concept or question above to
            practise it.
          </p>
        ) : term.length >= 2 && indexStatus === "loading" ? (
          <p className="rd-meta rd-bank-empty" role="status">
            Searching concepts…
          </p>
        ) : term.length >= 3 && questionStatus === "loading" ? (
          <p className="rd-meta rd-bank-empty" role="status">
            Searching questions…
          </p>
        ) : (term.length >= 2 && indexStatus === "error") ||
          (term.length >= 3 && questionStatus === "error") ? (
          <p className="rd-meta rd-bank-empty">No subjects match “{term}”.</p>
        ) : (
          <p className="rd-meta rd-bank-empty">
            {term
              ? `No subjects, concepts, or questions match “${term}”.`
              : "No subjects in this filter yet."}
          </p>
        )
      ) : (
        <ul className="rd-bank-list">
          {visibleSubjects.map((s) => {
            const pct =
              s.total > 0 ? Math.min(100, (s.answered / s.total) * 100) : 0;
            const barLabel =
              s.answered > 0
                ? `${s.subject}: ${n(s.answered)} of ${n(s.total)} answered${s.wrong > 0 ? `, ${n(s.wrong)} to fix` : ""}`
                : `${s.subject}: Not started, ${n(s.total)} questions`;
            return (
              <li key={s.subject} className="rd-bank-item">
                <Link
                  href={`/bank/${encodeURIComponent(s.subject)}`}
                  className="rd-bank-row rd-bank-row--marked"
                >
                  <SubjectMark
                    subject={s.subject}
                    size={34}
                    className="rd-bank-row__mark"
                  />
                  <div className="rd-bank-row__body">
                    <div className="rd-bank-row__top">
                      <span className="rd-bank-row__name">{s.subject}</span>
                      {s.wrong > 0 ? (
                        <span className="rd-bank-fix-pill rd-num">
                          {n(s.wrong)} to fix
                        </span>
                      ) : null}
                      <Chevron />
                    </div>
                    <p className="rd-meta rd-num rd-bank-row__meta">
                      {s.answered > 0
                        ? `${n(s.answered)} of ${n(s.total)} answered`
                        : `Not started · ${n(s.total)} ${s.total === 1 ? "question" : "questions"}`}
                    </p>
                    <div
                      className="rd-bank-bar"
                      role="img"
                      aria-label={barLabel}
                    >
                      <span
                        className="rd-bank-bar__fill"
                        style={{
                          width: `${pct}%`,
                          minWidth: s.answered > 0 ? "3px" : "0px",
                        }}
                      />
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
