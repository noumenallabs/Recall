'use client';

import Link from 'next/link';
import {useMemo, useState} from 'react';
import type {BankConcept} from '../../../lib/traps';
import type {SetSize} from '../../../lib/paged-run';
import {conceptState, practiceHref} from '../../../lib/bank-links';
import type {ConceptState} from '../../../lib/bank-links';
import {UtilityGlyph} from '../../svg/ExamPrimitives';
import {ChartTip} from './ChartTip';
import {CoverageBar} from './CoverageBar';

const n = (x: number) => x.toLocaleString('en-IN');
const ORDER: ConceptState[] = ['done', 'progress', 'weak', 'unseen'];
const NAME: Record<ConceptState, string> = {done: 'Done', progress: 'In progress', weak: 'Weak', unseen: 'Not started'};
type Filter = 'all' | ConceptState;

const FILL_BY_STATE: Record<ConceptState, string> = {
  done: 'var(--ok)',
  progress: 'var(--ink-blue)',
  weak: 'var(--pen)',
  unseen: 'var(--chart-unseen)',
};

const FILTER_GLYPH: Record<ConceptState, 'filter-mastered' | 'filter-all' | 'filter-weak' | 'filter-unseen'> = {
  done: 'filter-mastered',
  progress: 'filter-all',
  weak: 'filter-weak',
  unseen: 'filter-unseen',
};

/**
 * A subject's concepts: single-SVG vector grid (14×14 cells on 17px pitch) with a docked 44px
 * Concept Inspector Strip (eliminating 300–600 tiny Link DOM nodes), plus filter chips and list.
 */
export function ConceptExplorer({subject, concepts, setSize}: {subject: string; concepts: BankConcept[]; setSize?: SetSize}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const rows = useMemo(() => concepts.map((c) => ({...c, state: conceptState(c), key: fold(c.title)})), [concepts]);
  const counts = useMemo(() => {
    const k: Record<ConceptState, number> = {done: 0, progress: 0, weak: 0, unseen: 0};
    for (const r of rows) k[r.state] += 1;
    return k;
  }, [rows]);
  const map = useMemo(() => [...rows].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)), [rows]);
  const q = fold(query.trim());
  const shown = (r: (typeof rows)[number]) => (filter === 'all' || r.state === filter) && (!q || r.key.includes(q));
  const list = rows.filter(shown);
  const href = (c: BankConcept) => practiceHref({subject, concept: c.conceptId}, c.wrong > 0 ? 'wrong' : c.answered < c.total ? 'unseen' : 'all', setSize);

  const cols = 18;
  const pitch = 17;
  const cell = 14;
  const gridRows = Math.max(1, Math.ceil(map.length / cols));
  const svgW = cols * pitch;
  const svgH = gridRows * pitch;
  const inspected = map.find((c) => c.conceptId === inspectedId) ?? list[0] ?? null;

  return (
    <section className="concepts" aria-labelledby="concepts-h">
      <h2 id="concepts-h" className="student-h2">By concept</h2>

      <div className="concepts__filters" role="group" aria-label="Show concepts">
        <button type="button" className="chip-filter" aria-pressed={filter === 'all'} onClick={() => setFilter('all')} style={{display: 'inline-flex', alignItems: 'center', gap: 5}}>
          <UtilityGlyph kind="filter-all" size={12} />
          <span>All</span> <span className="chip-filter__n">{n(rows.length)}</span>
        </button>
        {ORDER.map((s) => (
          <button
            key={s}
            type="button"
            className="chip-filter"
            aria-pressed={filter === s}
            onClick={() => setFilter(filter === s ? 'all' : s)}
            disabled={counts[s] === 0}
            style={{display: 'inline-flex', alignItems: 'center', gap: 5}}
          >
            <UtilityGlyph kind={FILTER_GLYPH[s]} size={12} />
            <span>{NAME[s]}</span> <span className="chip-filter__n">{n(counts[s])}</span>
          </button>
        ))}
      </div>

      <div className="concepts__map-frame">
        {/* Pointer overview only: role="grid" needs row and gridcell children, so the matrix is one image. Every square is also a row in the list below, which is the keyboard and screen-reader path. */}
        <svg
          width="100%"
          viewBox={`0 0 ${svgW} ${svgH}`}
          role="img"
          aria-label={`${subject} concept matrix, ${rows.length} concepts`}
          style={{display: 'block', maxWidth: svgW, height: 'auto', cursor: 'pointer'}}
          onClick={(e) => {
            const target = e.target as SVGElement | null;
            const id = target?.getAttribute('data-cid');
            if (id) setInspectedId(id);
          }}
        >
          {map.map((c, idx) => {
            const x = (idx % cols) * pitch + 1;
            const y = Math.floor(idx / cols) * pitch + 1;
            const isDim = !shown(c);
            const isSelected = inspected?.conceptId === c.conceptId;
            return (
              <rect
                key={c.conceptId}
                data-cid={c.conceptId}
                x={x}
                y={y}
                width={cell}
                height={cell}
                rx={2.5}
                fill={FILL_BY_STATE[c.state]}
                opacity={isDim ? 0.2 : 1}
                stroke={isSelected ? 'var(--ink)' : 'none'}
                strokeWidth={isSelected ? 1.8 : 0}
              >
                <title>{`${c.title} — ${NAME[c.state]} (${n(c.answered)}/${n(c.total)})`}</title>
              </rect>
            );
          })}
        </svg>
        {inspected ? (
          <div className="concept-inspector" aria-live="polite">
            <div style={{minWidth: 0}}>
              <p className="concept-inspector__title" style={{margin: 0}}>{inspected.title}</p>
              <p className="ui-caption student-muted" style={{margin: 0}}>
                {NAME[inspected.state]} · {n(inspected.answered)}/{n(inspected.total)} answered
                {inspected.wrong > 0 ? ` · ${n(inspected.wrong)} wrong` : ''}
              </p>
            </div>
            <Link href={href(inspected)} className="concept-inspector__open">
              Open
            </Link>
          </div>
        ) : null}
      </div>
      <p className="ui-caption student-muted">Tap any square to inspect it, or pick a concept from the list below.</p>

      <label className="concepts__search">
        <span className="ui-caption">Find a concept</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. amyloidosis" autoComplete="off" />
      </label>
      <p className="ui-caption student-muted" aria-live="polite">
        {list.length === rows.length ? `${n(rows.length)} concepts` : `${n(list.length)} of ${n(rows.length)} concepts`}
      </p>

      {list.length === 0 ? (
        <p className="student-muted">No concepts match. Clear the search or pick another filter.</p>
      ) : (
        <ChartTip>
          <ul className="student-list">
            {list.map((c) => (
              <li key={c.conceptId}>
                <Link className="student-row concept-row" href={href(c)}>
                  <div className="student-row__main">
                    <p className="student-row__title">{c.title}</p>
                    <p className="ui-caption student-muted">
                      <i className="key" data-s={c.state} aria-hidden="true" /> {NAME[c.state]} · {n(c.answered)} of {n(c.total)} answered
                      {c.wrong > 0 ? ` · ${n(c.wrong)} wrong` : ''}
                    </p>
                    <CoverageBar right={c.correct} wrong={c.wrong} total={c.total} label={c.title} />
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
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
