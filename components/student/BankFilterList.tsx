"use client";

import conceptCatalog from "../../lib/concept-catalog-current.json";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { searchConcepts } from "../../lib/concept-search";
import type { ConceptEntry } from "../../lib/concept-search";
import type { BankSubject } from "../../lib/traps";
import { practiceHref } from "../../lib/bank-links";
import { Chip } from "../ui/Chip";
import { useAnnouncer } from "../ui/LiveRegion";
import { SubjectMark } from "../ui/SubjectMark";
import { Chevron } from "./Chevron";

export type BankChipFilter = "all" | "fix" | "started" | "new";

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
}: {
  subjects: BankSubject[];
  total: number;
  initialFilter?: BankChipFilter;
}) {
  const { announcePolite } = useAnnouncer();
  const [filter, setFilter] = useState<BankChipFilter>(initialFilter);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState<ConceptEntry[] | null>(null);
  const [indexStatus, setIndexStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const mountedRef = useRef(true);
  const hasInteractedRef = useRef(false);
  const announceModeRef = useRef<"immediate" | "debounced">("debounced");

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
    let message: string;
    if (subjectCount === 0) {
      if (term) {
        if (term.length >= 2 && indexStatus === "error") {
          message = `No subjects match “${term}”. Could not load concept search.`;
        } else if (term.length >= 2 && indexStatus === "loading") {
          message = "Searching concepts…";
        } else {
          message =
            conceptCount > 0
              ? `${conceptCount} matching ${conceptCount === 1 ? "concept" : "concepts"}. No subjects match “${term}”.`
              : `No subjects or concepts match “${term}”.`;
        }
      } else {
        message = "No subjects in this filter yet.";
      }
    } else if (term && conceptCount > 0) {
      message = `${subjectCount} ${subjectCount === 1 ? "subject" : "subjects"} and ${conceptCount} ${conceptCount === 1 ? "concept" : "concepts"} shown.`;
    } else {
      message = `${subjectCount} ${subjectCount === 1 ? "subject" : "subjects"} shown.`;
    }
    const debounceMs = announceModeRef.current === "debounced" ? 300 : 0;
    announcePolite(message, debounceMs);
  }, [
    visibleSubjects.length,
    conceptMatches.length,
    filter,
    term,
    indexStatus,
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
          <button
            type="button"
            className="ui-btn ui-btn--secondary"
            onClick={requestConceptIndex}
          >
            Retry
          </button>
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
        term.length >= 2 && indexStatus === "error" ? (
          <p className="rd-meta rd-bank-empty">No subjects match “{term}”.</p>
        ) : term.length >= 2 && indexStatus === "loading" ? (
          <p className="rd-meta rd-bank-empty" role="status">
            Searching concepts…
          </p>
        ) : (
          <p className="rd-meta rd-bank-empty">
            {term
              ? conceptMatches.length > 0
                ? "No subjects match that name. Tap a concept above to practise it."
                : `No subjects or concepts match “${term}”.`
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
