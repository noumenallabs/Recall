"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { BankConcept } from "../../../lib/traps";
import type { SetSize } from "../../../lib/paged-run";
import { conceptState, practiceHref } from "../../../lib/bank-links";
import type { ConceptState } from "../../../lib/bank-links";
import { UtilityGlyph } from "../../svg/ExamPrimitives";
import { Chip } from "../../ui/Chip";
import { ChartTip } from "./ChartTip";
import { CoverageBar } from "./CoverageBar";

const n = (x: number) => x.toLocaleString("en-IN");
const ORDER: ConceptState[] = ["done", "progress", "weak", "unseen"];
const NAME: Record<ConceptState, string> = {
  done: "Done",
  progress: "In progress",
  weak: "Weak",
  unseen: "Not started",
};
type Filter = "all" | ConceptState;

const FILTER_GLYPH: Record<
  ConceptState,
  "filter-mastered" | "filter-all" | "filter-weak" | "filter-unseen"
> = {
  done: "filter-mastered",
  progress: "filter-all",
  weak: "filter-weak",
  unseen: "filter-unseen",
};

function ConceptStateMark({ state }: { state: ConceptState }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      className="concepts__cell-svg"
    >
      {state === "done" && (
        <>
          <rect x="1" y="1" width="14" height="14" rx="2.5" fill="var(--ok)" />
          <path
            d="M4.2 8.3 L6.8 10.9 L11.8 5.3"
            fill="none"
            stroke="var(--bg)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {state === "progress" && (
        <>
          <rect
            x="1"
            y="1"
            width="14"
            height="14"
            rx="2.5"
            fill="var(--ink-blue-soft)"
          />
          <rect
            x="1"
            y="1"
            width="14"
            height="14"
            rx="2.5"
            fill="url(#recall-hatch-ink)"
            stroke="var(--ink-blue)"
            strokeWidth="1.25"
          />
        </>
      )}
      {state === "weak" && (
        <>
          <rect
            x="1.25"
            y="1.25"
            width="13.5"
            height="13.5"
            rx="2.5"
            fill="var(--trap-soft)"
          />
          <rect
            x="1.25"
            y="1.25"
            width="13.5"
            height="13.5"
            rx="2.5"
            fill="url(#recall-hatch-pen)"
            stroke="var(--pen)"
            strokeWidth="2.25"
          />
        </>
      )}
      {state === "unseen" && (
        <rect
          x="1.25"
          y="1.25"
          width="13.5"
          height="13.5"
          rx="2.5"
          fill="var(--surface)"
          stroke="var(--chart-unseen)"
          strokeWidth="1.25"
        />
      )}
    </svg>
  );
}

/**
 * A subject's concepts: keyboard-navigable button matrix with non-color pattern/glyph cues
 * and a docked 44px Concept Inspector Strip, plus filter chips and list.
 */
export function ConceptExplorer({
  subject,
  concepts,
  setSize,
}: {
  subject: string;
  concepts: BankConcept[];
  setSize?: SetSize;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const matrixRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rows = useMemo(
    () =>
      concepts.map((c) => ({
        ...c,
        state: conceptState(c),
        key: fold(c.title),
      })),
    [concepts],
  );
  const counts = useMemo(() => {
    const k: Record<ConceptState, number> = {
      done: 0,
      progress: 0,
      weak: 0,
      unseen: 0,
    };
    for (const r of rows) k[r.state] += 1;
    return k;
  }, [rows]);
  const map = useMemo(
    () =>
      [...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)),
    [rows],
  );
  const q = fold(query.trim());
  const shown = (r: (typeof rows)[number]) =>
    (filter === "all" || r.state === filter) && (!q || r.key.includes(q));
  const list = rows.filter(shown);
  const href = (c: BankConcept) =>
    practiceHref(
      { subject, concept: c.conceptId },
      c.wrong > 0 ? "wrong" : c.answered < c.total ? "unseen" : "all",
      setSize,
    );

  const inspected =
    map.find((c) => c.conceptId === inspectedId) ?? list[0] ?? null;
  const trimmedTitle = inspected ? inspected.title.trim() : "";
  const safeActiveIdx = Math.min(activeIdx, Math.max(0, map.length - 1));

  const getColumnCount = () => {
    const el = matrixRef.current;
    if (!el || typeof window === "undefined") return 13;
    const cols = window
      .getComputedStyle(el)
      .gridTemplateColumns.split(" ")
      .filter(Boolean).length;
    return cols > 0 ? cols : 13;
  };

  const handleCellKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (map.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") {
      nextIdx = Math.min(map.length - 1, idx + 1);
    } else if (e.key === "ArrowLeft") {
      nextIdx = Math.max(0, idx - 1);
    } else if (e.key === "ArrowDown") {
      nextIdx = Math.min(map.length - 1, idx + getColumnCount());
    } else if (e.key === "ArrowUp") {
      nextIdx = Math.max(0, idx - getColumnCount());
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = map.length - 1;
    } else {
      return;
    }

    e.preventDefault();
    setActiveIdx(nextIdx);
    cellRefs.current[nextIdx]?.focus();
  };

  return (
    <section className="concepts" aria-labelledby="concepts-h">
      <h2 id="concepts-h" className="student-h2">
        By concept
      </h2>

      <div
        className="concepts__filters"
        role="group"
        aria-label="Show concepts"
      >
        <Chip
          size="compact"
          showCheck={false}
          selected={filter === "all"}
          count={n(rows.length)}
          onClick={() => setFilter("all")}
        >
          <span className="concepts__chip-label">
            <UtilityGlyph kind="filter-all" size={12} />
            <span>All</span>
          </span>
        </Chip>
        {ORDER.map((s) => (
          <Chip
            key={s}
            size="compact"
            showCheck={false}
            selected={filter === s}
            count={n(counts[s])}
            onClick={() => setFilter(filter === s ? "all" : s)}
            disabled={counts[s] === 0}
          >
            <span className="concepts__chip-label">
              <UtilityGlyph kind={FILTER_GLYPH[s]} size={12} />
              <span>{NAME[s]}</span>
            </span>
          </Chip>
        ))}
      </div>

      <div className="concepts__map-frame">
        <div
          ref={matrixRef}
          className="concepts__matrix"
          role="group"
          aria-label={`${subject} concept matrix, ${rows.length} ${rows.length === 1 ? "concept" : "concepts"}`}
        >
          {map.map((c, idx) => {
            const isDim = !shown(c);
            const isSelected = inspected?.conceptId === c.conceptId;
            const label = `${c.title}, ${NAME[c.state]}, ${n(c.answered)} of ${n(c.total)} answered${c.wrong > 0 ? `, ${n(c.wrong)} wrong` : ""}`;
            return (
              <button
                key={c.conceptId}
                ref={(el) => {
                  cellRefs.current[idx] = el;
                }}
                type="button"
                className="concepts__cell"
                data-state={c.state}
                data-dim={isDim ? "true" : undefined}
                aria-pressed={isSelected}
                aria-label={label}
                title={`${c.title} — ${NAME[c.state]} (${n(c.answered)}/${n(c.total)})`}
                tabIndex={idx === safeActiveIdx ? 0 : -1}
                onFocus={() => setActiveIdx(idx)}
                onClick={() => {
                  setActiveIdx(idx);
                  setInspectedId(c.conceptId);
                }}
                onKeyDown={(e) => handleCellKeyDown(e, idx)}
              >
                <ConceptStateMark state={c.state} />
              </button>
            );
          })}
        </div>
        {inspected ? (
          <div className="concept-inspector" aria-live="polite">
            <div className="concept-inspector__body">
              <p className="concept-inspector__title">{inspected.title}</p>
              <p className="ui-caption student-muted concept-inspector__meta">
                {NAME[inspected.state]} · {n(inspected.answered)}/
                {n(inspected.total)} answered
                {inspected.wrong > 0 ? ` · ${n(inspected.wrong)} wrong` : ""}
              </p>
            </div>
            <Link
              href={href(inspected)}
              className="concept-inspector__open"
              aria-label={trimmedTitle ? `Open ${trimmedTitle}` : undefined}
            >
              Open
            </Link>
          </div>
        ) : null}
      </div>
      <p className="ui-caption student-muted">
        Select any square to inspect it, or pick a concept from the list below.
      </p>

      <label className="concepts__search">
        <span className="ui-caption">Find a concept</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. amyloidosis"
          autoComplete="off"
        />
      </label>
      <p className="ui-caption student-muted" aria-live="polite">
        {list.length === rows.length
          ? `${n(rows.length)} ${rows.length === 1 ? "concept" : "concepts"}`
          : `${n(list.length)} of ${n(rows.length)} ${rows.length === 1 ? "concept" : "concepts"}`}
      </p>

      {list.length === 0 ? (
        <p className="student-muted">
          No concepts match. Clear the search or pick another filter.
        </p>
      ) : (
        <ChartTip>
          <ul className="student-list">
            {list.map((c) => (
              <li key={c.conceptId}>
                <Link className="student-row concept-row" href={href(c)}>
                  <div className="student-row__main">
                    <p className="student-row__title">{c.title}</p>
                    <p className="ui-caption student-muted">
                      <i className="key" data-s={c.state} aria-hidden="true" />{" "}
                      {NAME[c.state]} · {n(c.answered)} of {n(c.total)} answered
                      {c.wrong > 0 ? ` · ${n(c.wrong)} wrong` : ""}
                    </p>
                    <CoverageBar
                      right={c.correct}
                      wrong={c.wrong}
                      total={c.total}
                      label={c.title}
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </ChartTip>
      )}
    </section>
  );
}

function fold(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
