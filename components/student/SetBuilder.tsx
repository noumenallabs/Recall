'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui';
import type {BankDifficulty, BankSource, BankSourceCounts, BankSubject, PyqExam} from '../../lib/traps';
import {DEFAULT_SET_SIZE, SET_SIZES, type SetSize} from '../../lib/paged-run';
import {realActions} from './actions';

const DEFAULT_FILTER_KEY = 'all|any';

const EMPTY_COUNTS: BankSourceCounts = {
  unseen: 0,
  wrong: 0,
  guessed_right: 0,
  confident_miss: 0,
  due_week: 0,
  saved: 0,
  all: 0,
  byPyq: {neet_pg: 0, ini_cet: 0, fmge: 0},
  highYield: 0,
  byDifficulty: {any: 0, easy: 0, medium: 0, hard: 0},
};

function makeFilterKey(
  allSelected: boolean,
  selectedSubjects: ReadonlyArray<string>,
  difficulty: BankDifficulty,
  pyqExams: ReadonlyArray<PyqExam>,
  highYieldOnly: boolean,
): string {
  const subjectKey = allSelected ? 'all' : [...selectedSubjects].sort().join(',');
  const base = `${subjectKey}|${difficulty}`;
  if (pyqExams.length === 0 && !highYieldOnly) return base;
  const pyqKey = [...pyqExams].sort().join(',');
  return `${base}|${pyqKey}|${highYieldOnly ? '1' : '0'}`;
}

const SOURCES: ReadonlyArray<{id: BankSource; label: string}> = [
  {id: 'unseen', label: 'Unseen'},
  {id: 'wrong', label: 'Wrong'},
  {id: 'guessed_right', label: 'Guessed right'},
  {id: 'confident_miss', label: 'Sure but wrong'},
  {id: 'due_week', label: 'Due this week'},
  {id: 'saved', label: 'Saved'},
  {id: 'all', label: 'All'},
];

const PYQ_OPTIONS: ReadonlyArray<{id: PyqExam; label: string}> = [
  {id: 'neet_pg', label: 'NEET PG'},
  {id: 'ini_cet', label: 'INI-CET'},
  {id: 'fmge', label: 'FMGE'},
];

const DIFFICULTIES: ReadonlyArray<{id: BankDifficulty; label: string}> = [
  {id: 'any', label: 'Any'},
  {id: 'easy', label: 'Easy'},
  {id: 'medium', label: 'Medium'},
  {id: 'hard', label: 'Hard'},
];

const fmt = (x: number) => x.toLocaleString('en-IN');

export function SetBuilder({
  subjects,
  initialCounts,
  initialSetSize = DEFAULT_SET_SIZE,
}: {
  subjects: ReadonlyArray<BankSubject>;
  initialCounts: BankSourceCounts | null;
  initialSetSize?: SetSize;
}) {
  const router = useRouter();
  const sortedSubjects = useMemo(() => {
    return [...subjects].sort((a, b) => {
      const rateA = a.answered > 0 ? a.correct / a.answered : 1;
      const rateB = b.answered > 0 ? b.correct / b.answered : 1;
      return rateA - rateB || a.subject.localeCompare(b.subject);
    });
  }, [subjects]);

  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(() => sortedSubjects.map((s) => s.subject));
  const [sources, setSources] = useState<BankSource[]>(['unseen']);
  const [difficulty, setDifficulty] = useState<BankDifficulty>('any');
  const [pyqExams, setPyqExams] = useState<PyqExam[]>([]);
  const [highYieldOnly, setHighYieldOnly] = useState(false);
  const [checkpointSize, setCheckpointSize] = useState<SetSize>(initialSetSize);
  const [counts, setCounts] = useState<BankSourceCounts | null>(initialCounts);
  const [loadingCounts, setLoadingCounts] = useState(false);

  const allSelected = sortedSubjects.length > 0 && selectedSubjects.length === sortedSubjects.length;
  const filterKey = useMemo(
    () => makeFilterKey(allSelected, selectedSubjects, difficulty, pyqExams, highYieldOnly),
    [allSelected, difficulty, highYieldOnly, pyqExams, selectedSubjects],
  );

  const countsCacheRef = useRef<Map<string, BankSourceCounts>>(
    new Map(initialCounts ? [[DEFAULT_FILTER_KEY, initialCounts]] : []),
  );
  const activeFilterKeyRef = useRef(filterKey);
  activeFilterKeyRef.current = filterKey;

  useEffect(() => {
    if (initialCounts) {
      countsCacheRef.current.set(DEFAULT_FILTER_KEY, initialCounts);
      if (activeFilterKeyRef.current === DEFAULT_FILTER_KEY) {
        setCounts(initialCounts);
        setLoadingCounts(false);
      }
    } else {
      countsCacheRef.current.delete(DEFAULT_FILTER_KEY);
    }
  }, [initialCounts]);

  useEffect(() => {
    if (selectedSubjects.length === 0) {
      setCounts(EMPTY_COUNTS);
      setLoadingCounts(false);
      return;
    }
    const cached = countsCacheRef.current.get(filterKey);
    if (cached) {
      setCounts(cached);
      setLoadingCounts(false);
      return;
    }
    let alive = true;
    setLoadingCounts(true);
    const arg = allSelected ? null : selectedSubjects;
    const pyqArg = pyqExams.length > 0 ? pyqExams : null;
    void realActions.bankSourceCountsAction(arg, difficulty, pyqArg, highYieldOnly).then((r) => {
      if (r.ok && r.data) {
        countsCacheRef.current.set(filterKey, r.data);
      }
      if (!alive) return;
      setLoadingCounts(false);
      if (r.ok && r.data) setCounts(r.data);
    });
    return () => { alive = false; };
  }, [allSelected, difficulty, filterKey, highYieldOnly, pyqExams, selectedSubjects]);

  function toggleSource(id: BankSource) {
    if (id === 'all') {
      setSources(['all']);
      return;
    }
    setSources((prev) => {
      const withoutAll = prev.filter((s) => s !== 'all');
      if (withoutAll.includes(id)) {
        const next = withoutAll.filter((s) => s !== id);
        return next.length > 0 ? next : ['all'];
      }
      return [...withoutAll, id];
    });
  }

  function togglePyq(exam: PyqExam) {
    setPyqExams((prev) => (prev.includes(exam) ? prev.filter((e) => e !== exam) : [...prev, exam]));
  }

  function toggleSubject(subject: string) {
    setSelectedSubjects((prev) =>
      prev.includes(subject) ? prev.filter((s) => s !== subject) : [...prev, subject],
    );
  }

  function pickCheckpointSize(next: SetSize) {
    setCheckpointSize(next);
    void realActions.setSetSizeAction(next);
  }

  function startSet() {
    if (selectedSubjects.length === 0) return;
    const params = new URLSearchParams();
    params.set('custom', '1');
    if (!allSelected) params.set('subjects', selectedSubjects.join(','));
    params.set('sources', sources.join(','));
    params.set('difficulty', difficulty);
    if (pyqExams.length > 0) params.set('pyq', pyqExams.join(','));
    if (highYieldOnly) params.set('hy', '1');
    params.set('size', String(checkpointSize));
    router.push(`/bank/practice?${params.toString()}`);
  }

  const noSubjects = selectedSubjects.length === 0;
  // Sources overlap (a question can be both wrong and due this week), so with several picked the
  // sum is a ceiling, not an exact count. One source, or All, gives the exact number.
  const sourceSum = counts ? sources.reduce((n, id) => n + (counts[id] ?? 0), 0) : null;
  const exact = sources.length === 1;
  const noneMatch = sourceSum === 0;
  const startLabel = noSubjects
    ? 'Pick at least one subject'
    : sourceSum === null
      ? 'Start practice'
      : noneMatch
        ? 'No questions match'
        : exact
          ? `Start practice (${fmt(sourceSum)})`
          : `Start practice (up to ${fmt(sourceSum)})`;

  return (
    <details className="student-more" style={{marginTop: 16, marginBottom: 16}}>
      <summary>Build a custom set</summary>
      <div className="student-more__body">
        <div className="student-section">
          <p className="ui-small"><strong>Sources</strong></p>
          <div className="student-chips" role="group" aria-label="Question sources">
            {SOURCES.map((s) => {
              const pressed = sources.includes(s.id);
              const n = counts ? counts[s.id] : null;
              return (
                <button
                  key={s.id}
                  type="button"
                  className="ui-chip"
                  aria-pressed={pressed}
                  onClick={() => toggleSource(s.id)}
                >
                  <span>{s.label}</span>
                  {n !== null ? <span className="ui-num">({fmt(n)})</span> : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="student-section">
          <p className="ui-small"><strong>PYQ exams &amp; high-yield</strong></p>
          <div className="student-chips" role="group" aria-label="PYQ exams and high-yield filters">
            {PYQ_OPTIONS.map((exam) => {
              const pressed = pyqExams.includes(exam.id);
              const n = counts?.byPyq ? counts.byPyq[exam.id] : null;
              return (
                <button
                  key={exam.id}
                  type="button"
                  className="ui-chip"
                  aria-pressed={pressed}
                  onClick={() => togglePyq(exam.id)}
                >
                  <span>{exam.label}</span>
                  {n !== null ? <span className="ui-num">({fmt(n)})</span> : null}
                </button>
              );
            })}
            <button
              type="button"
              className="ui-chip"
              aria-pressed={highYieldOnly}
              onClick={() => setHighYieldOnly((prev) => !prev)}
            >
              <span>High-yield only</span>
              {typeof counts?.highYield === 'number' ? (
                <span className="ui-num">({fmt(counts.highYield)})</span>
              ) : null}
            </button>
          </div>
          <p className="ui-small student-muted">
            Leave all PYQ exams unselected to include both previous-year and original questions.
          </p>
        </div>

        <div className="student-section">
          <p className="ui-small"><strong>Difficulty</strong></p>
          <div className="student-chips" role="radiogroup" aria-label="Difficulty">
            {DIFFICULTIES.map((d) => {
              const n = counts?.byDifficulty ? counts.byDifficulty[d.id] : null;
              return (
                <button
                  key={d.id}
                  type="button"
                  role="radio"
                  className="ui-chip"
                  aria-checked={difficulty === d.id}
                  aria-pressed={difficulty === d.id}
                  onClick={() => setDifficulty(d.id)}
                >
                  <span>{d.label}</span>
                  {n !== null ? <span className="ui-num">({fmt(n)})</span> : null}
                </button>
              );
            })}
          </div>
          <p className="ui-small student-muted">
            Uses author-assigned difficulty on new questions, switching to student first-attempt accuracy (Easy &gt;70%, Medium 50–70%, Hard &lt;50%) at 50+ attempts. Untagged questions appear in Any.
          </p>
        </div>

        <div className="student-section">
          <p className="ui-small"><strong>Checkpoint every</strong></p>
          <div className="student-chips" role="radiogroup" aria-label="Questions before checkpoint">
            {SET_SIZES.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                className="ui-chip ui-num"
                aria-checked={checkpointSize === c}
                aria-pressed={checkpointSize === c}
                onClick={() => pickCheckpointSize(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <p className="ui-small student-muted">
            Summary appears every {checkpointSize} questions; keep going until the pool runs out.
          </p>
        </div>

        <div className="student-section">
          <div className="student-count-row">
            <p className="ui-small">
              <strong>Subjects</strong> ({selectedSubjects.length} of {sortedSubjects.length})
            </p>
            <div className="student-actions-row">
              <button
                type="button"
                className="ui-btn ui-btn--ghost"
                onClick={() => setSelectedSubjects(sortedSubjects.map((s) => s.subject))}
              >
                Select all
              </button>
              <button
                type="button"
                className="ui-btn ui-btn--ghost"
                onClick={() => setSelectedSubjects([])}
              >
                Clear all
              </button>
            </div>
          </div>
          <div className="student-chips" role="group" aria-label="Subjects, weakest first">
            {sortedSubjects.map((s) => (
              <button
                key={s.subject}
                type="button"
                className="ui-chip"
                aria-pressed={selectedSubjects.includes(s.subject)}
                onClick={() => toggleSubject(s.subject)}
              >
                <span>{s.subject}</span>
                <span className="ui-num">({fmt(s.total)})</span>
              </button>
            ))}
          </div>
        </div>

        <Button
          size="lg"
          className="student-cta"
          disabled={noSubjects || loadingCounts || noneMatch}
          onClick={startSet}
        >
          {startLabel}
        </Button>
      </div>
    </details>
  );
}
