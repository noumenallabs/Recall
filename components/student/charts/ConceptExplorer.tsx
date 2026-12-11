'use client';

import Link from 'next/link';
import {useMemo, useState} from 'react';
import type {BankConcept} from '../../../lib/traps';
import {conceptState, practiceHref} from '../../../lib/bank-links';
import type {ConceptState} from '../../../lib/bank-links';
import {ChartTip} from './ChartTip';
import {CoverageBar} from './CoverageBar';

const n = (x: number) => x.toLocaleString('en-IN');
const ORDER: ConceptState[] = ['done', 'progress', 'weak', 'unseen'];
const NAME: Record<ConceptState, string> = {done: 'Done', progress: 'In progress', weak: 'Weak', unseen: 'Not started'};
type Filter = 'all' | ConceptState;

/**
 * A subject's concepts: a map of squares (one per concept, grouped by state) whose key doubles as
 * the filter, a search box, and the list. Concepts arrive sorted by title.
 */
export function ConceptExplorer({subject, concepts}: {subject: string; concepts: BankConcept[]}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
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
  const href = (c: BankConcept) => practiceHref({subject, concept: c.conceptId}, c.wrong > 0 ? 'wrong' : c.answered < c.total ? 'unseen' : 'all');

  return (
    <section className="concepts" aria-labelledby="concepts-h">
      <h2 id="concepts-h" className="student-h2">By concept</h2>

      <div className="concepts__filters" role="group" aria-label="Show concepts">
        <button type="button" className="chip-filter" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          All <span className="chip-filter__n">{n(rows.length)}</span>
        </button>
        {ORDER.map((s) => (
          <button key={s} type="button" className="chip-filter" aria-pressed={filter === s} onClick={() => setFilter(filter === s ? 'all' : s)} disabled={counts[s] === 0}>
            <i className="key" data-s={s} aria-hidden="true" />
            {NAME[s]} <span className="chip-filter__n">{n(counts[s])}</span>
          </button>
        ))}
      </div>

      <ChartTip className="concepts__map-frame">
        {/* Decorative overview: every square is also a row in the list below, which is the accessible path. */}
        <div className="concepts__map" aria-hidden="true">
          {map.map((c) => (
            <Link
              key={c.conceptId}
              href={href(c)}
              tabIndex={-1}
              className="concepts__sq"
              data-s={c.state}
              data-dim={!shown(c) || undefined}
              data-tip={c.title}
              data-tip-label={`${n(c.answered)} of ${n(c.total)} answered${c.wrong > 0 ? ` · ${n(c.wrong)} wrong` : ''}`}
            />
          ))}
        </div>
      </ChartTip>
      <p className="ui-caption student-muted">Each square is one concept. Tap a square or a row to practise it.</p>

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
