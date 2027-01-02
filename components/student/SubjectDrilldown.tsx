'use client';

import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import {ChevronDown} from 'lucide-react';
import {useStudentActions} from './actions-context';
import {LazyPanelBoundary} from './LazyPanelBoundary';
import type {BankConcept, SubjectPacingRow, SubjectScore} from '../../lib/traps';

type ConceptCacheEntry =
  | {status: 'loading'}
  | {status: 'ready'; concepts: BankConcept[]}
  | {status: 'error'; error: string};

interface SubjectDrilldownContextValue {
  cache: Record<string, ConceptCacheEntry>;
  loadSubject: (subject: string, force?: boolean) => void;
  sureWrongBySubject: Record<string, number>;
}

const SubjectDrilldownContext = createContext<SubjectDrilldownContextValue | null>(null);

function useLocalDrilldownStore(sureWrongBySubject: Record<string, number>): SubjectDrilldownContextValue {
  const [cache, setCache] = useState<Record<string, ConceptCacheEntry>>({});
  const cacheRef = useRef<Record<string, ConceptCacheEntry>>({});
  const inFlightRef = useRef<Set<string>>(new Set());

  const {actions} = useStudentActions();
  const loadSubject = useCallback(
    (subject: string, force = false) => {
      if (!force && (cacheRef.current[subject]?.status === 'ready' || inFlightRef.current.has(subject))) {
        return;
      }
      inFlightRef.current.add(subject);
      const loadingEntry: ConceptCacheEntry = {status: 'loading'};
      cacheRef.current = {...cacheRef.current, [subject]: loadingEntry};
      setCache((prev) => ({...prev, [subject]: loadingEntry}));

      void actions
        .bankConceptsAction(subject)
        .then((res) => {
          const nextEntry: ConceptCacheEntry = res.ok
            ? {status: 'ready', concepts: res.data}
            : {status: 'error', error: res.message || `Could not load concepts for ${subject}.`};
          cacheRef.current = {...cacheRef.current, [subject]: nextEntry};
          setCache((prev) => ({...prev, [subject]: nextEntry}));
        })
        .catch(() => {
          const nextEntry: ConceptCacheEntry = {
            status: 'error',
            error: `Could not load concepts for ${subject}.`,
          };
          cacheRef.current = {...cacheRef.current, [subject]: nextEntry};
          setCache((prev) => ({...prev, [subject]: nextEntry}));
        })
        .finally(() => {
          inFlightRef.current.delete(subject);
        });
    },
    [actions],
  );

  return useMemo(
    () => ({cache, loadSubject, sureWrongBySubject}),
    [cache, loadSubject, sureWrongBySubject],
  );
}

export function SubjectDrilldownProvider({
  sureWrongBySubject = {},
  children,
}: {
  sureWrongBySubject?: Record<string, number>;
  children: ReactNode;
}) {
  const store = useLocalDrilldownStore(sureWrongBySubject);
  return <SubjectDrilldownContext.Provider value={store}>{children}</SubjectDrilldownContext.Provider>;
}

const EMPTY_MAP: Record<string, number> = {};

export function useSubjectDrilldown(): SubjectDrilldownContextValue {
  const ctx = useContext(SubjectDrilldownContext);
  const fallback = useLocalDrilldownStore(EMPTY_MAP);
  return ctx ?? fallback;
}

export function useExpandedSubject() {
  const {loadSubject} = useSubjectDrilldown();
  const [expanded, setExpanded] = useState<string | null>(null);
  const idPrefix = useId();

  const toggle = useCallback(
    (subject: string) => {
      setExpanded((prev) => {
        if (prev === subject) return null;
        loadSubject(subject);
        return subject;
      });
    },
    [loadSubject],
  );

  const panelIdFor = useCallback(
    (subject: string) => `${idPrefix}-${subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    [idPrefix],
  );

  return {expanded, toggle, panelIdFor};
}

const loadSubjectDrilldownDrawer = () =>
  import('./SubjectDrilldownDrawer').then((mod) => mod.SubjectDrilldownDrawer);

function SubjectDrilldownDrawerLoading() {
  return (
    <div className="ms2-drill-drawer" role="status" aria-label="Loading subject concepts">
      <p className="ms2-meta">Loading concepts…</p>
    </div>
  );
}

const InitialLazySubjectDrilldownDrawer = dynamic(loadSubjectDrilldownDrawer, {
  ssr: false,
  loading: SubjectDrilldownDrawerLoading,
});

export function LazySubjectDrilldownDrawer({
  subject,
  panelId,
  sureWrongCountOverride,
}: {
  subject: string;
  panelId: string;
  sureWrongCountOverride?: number;
}) {
  const [Drawer, setDrawer] = useState(() => InitialLazySubjectDrilldownDrawer);
  return (
    <LazyPanelBoundary
      key={panelId}
      label={`${subject} concepts`}
      onRetry={() =>
        setDrawer(() =>
          dynamic(loadSubjectDrilldownDrawer, {
            ssr: false,
            loading: SubjectDrilldownDrawerLoading,
          }),
        )
      }
    >
      <Drawer subject={subject} panelId={panelId} sureWrongCountOverride={sureWrongCountOverride} />
    </LazyPanelBoundary>
  );
}

const pctN = (correct: number, answered: number) => (answered > 0 ? Math.round((correct * 100) / answered) : null);

export function InteractiveSubjectRows({
  rows,
  slippingBySubject,
}: {
  rows: SubjectScore[];
  slippingBySubject: Record<string, number>;
}) {
  const {expanded, toggle, panelIdFor} = useExpandedSubject();
  const sorted = [...rows].sort((a, b) => a.correct / a.answered - b.correct / b.answered || a.subject.localeCompare(b.subject));

  return (
    <ul className="ms2-subjects" aria-label="By subject, weakest first">
      {sorted.map((s) => {
        const p = pctN(s.correct, s.answered) ?? 0;
        const d = slippingBySubject[s.subject] ?? 0;
        const isLow = p < 50;
        const isOpen = expanded === s.subject;
        const panelId = panelIdFor(s.subject);
        return (
          <li key={s.subject} className="ms2-subj-item" data-expanded={isOpen ? 'true' : undefined}>
            <button
              type="button"
              className="ms2-subj-row ms2-subj-trigger"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggle(s.subject)}
            >
              <span className="ms2-subj-row__name">{s.subject}</span>
              <span className="ms2-subj-row__frac ms2-meta ui-num">{s.correct}/{s.answered}</span>
              <span className="ms2-subj-row__pct ui-num" data-low={isLow ? 'true' : 'false'}>
                {p}%
              </span>
              <span className="ms2-subj-row__bar" role="img" aria-label={`${s.subject} ${p}% right`}>
                <span className="ms2-subj-row__fill" data-low={isLow ? 'true' : 'false'} style={{width: `${p}%`}} />
              </span>
              <span className="ms2-subj-row__due ui-num" data-empty={d === 0 ? 'true' : undefined}>
                {d > 0 ? `${d} due` : '–'}
              </span>
              <ChevronDown
                size={18}
                className="ms2-drill-chev"
                data-open={isOpen ? 'true' : undefined}
                aria-hidden="true"
                focusable="false"
              />
            </button>
            {isOpen ? <LazySubjectDrilldownDrawer subject={s.subject} panelId={panelId} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

export function InteractivePaceBySubject({rows, targetSec}: {rows: SubjectPacingRow[]; targetSec: number}) {
  const {expanded, toggle, panelIdFor} = useExpandedSubject();
  const sorted = [...rows].sort((a, b) => b.avgSec - a.avgSec || a.subject.localeCompare(b.subject));
  const maxScale = Math.max(100, Math.ceil(Math.max(targetSec, ...sorted.map((r) => r.avgSec)) / 10) * 10);
  const targetX = Math.max(4, Math.min(96, (targetSec / maxScale) * 100));

  return (
    <ul className="ms2-pace-list" aria-label="Pace by subject, slowest first">
      {sorted.map((row) => {
        const rounded = Math.round(row.avgSec);
        const isOver = row.avgSec > targetSec;
        const fillW = Math.max(2, Math.min(100, (row.avgSec / maxScale) * 100));
        const statusParts: string[] = [];
        if (row.overtimeCount > 0) statusParts.push(`${row.overtimeCount} overtime`);
        if (row.rushedWrongCount > 0) statusParts.push(`${row.rushedWrongCount} rushed wrong`);
        const statusText = statusParts.length > 0 ? statusParts.join(' · ') : isOver ? 'Over target' : 'On pace';
        const isOpen = expanded === row.subject;
        const panelId = panelIdFor(row.subject);
        return (
          <li key={row.subject} className="ms2-pace-item" data-expanded={isOpen ? 'true' : undefined}>
            <button
              type="button"
              className="ms2-pace-row ms2-pace-trigger"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => toggle(row.subject)}
            >
              <span className="ms2-pace-row__name">{row.subject}</span>
              <span className="ms2-pace-row__avg ui-num">{rounded}s avg</span>
              <span className="ms2-pace-row__bar">
                <svg
                  width="100%"
                  height="14"
                  viewBox="0 0 100 14"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`${row.subject}: ${rounded} seconds average against ${targetSec} second target, ${isOver ? 'over target' : 'on pace'}`}
                  className="ms2-pace-row__svg"
                >
                  <rect x="0" y="4" width="100" height="6" rx="3" className="ms2-pace-track" />
                  <rect
                    x="0"
                    y="4"
                    width={fillW}
                    height="6"
                    rx="3"
                    className={isOver ? 'ms2-pace-fill ms2-pace-fill--over' : 'ms2-pace-fill'}
                  />
                  <line x1={targetX} y1="0" x2={targetX} y2="14" className="ms2-pace-tick" />
                </svg>
              </span>
              <span className="ms2-pace-row__meta ui-num" data-over={isOver ? 'true' : 'false'}>
                {statusText}
              </span>
              <ChevronDown
                size={18}
                className="ms2-drill-chev"
                data-open={isOpen ? 'true' : undefined}
                aria-hidden="true"
                focusable="false"
              />
            </button>
            {isOpen ? <LazySubjectDrilldownDrawer subject={row.subject} panelId={panelId} /> : null}
          </li>
        );
      })}
    </ul>
  );
}
