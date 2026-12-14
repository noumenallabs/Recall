'use client';

import {useEffect, useMemo, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Button} from '../ui';
import type {BankDifficulty, BankSource, BankSourceCounts, BankSubject} from '../../lib/traps';
import {realActions} from './actions';

const SOURCES: ReadonlyArray<{id: BankSource; label: string}> = [
  {id: 'unseen', label: 'Unseen'},
  {id: 'wrong', label: 'Wrong'},
  {id: 'guessed_right', label: 'Guessed right'},
  {id: 'confident_miss', label: 'Sure but wrong'},
  {id: 'due_week', label: 'Due this week'},
  {id: 'saved', label: 'Saved'},
  {id: 'all', label: 'All'},
];

const DIFFICULTIES: ReadonlyArray<{id: BankDifficulty; label: string}> = [
  {id: 'any', label: 'Any'},
  {id: 'easy', label: 'Easy (>70%)'},
  {id: 'medium', label: 'Medium (50–70%)'},
  {id: 'hard', label: 'Hard (<50%)'},
];

const COUNTS = [10, 20, 30, 50] as const;

export function SetBuilder({
  subjects,
  initialCounts,
}: {
  subjects: ReadonlyArray<BankSubject>;
  initialCounts: BankSourceCounts | null;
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
  const [limit, setLimit] = useState<number>(20);
  const [counts, setCounts] = useState<BankSourceCounts | null>(initialCounts);
  const [loadingCounts, setLoadingCounts] = useState(false);

  const allSelected = selectedSubjects.length === sortedSubjects.length;

  useEffect(() => {
    if (selectedSubjects.length === 0) {
      setCounts({
        unseen: 0,
        wrong: 0,
        guessed_right: 0,
        confident_miss: 0,
        due_week: 0,
        saved: 0,
        all: 0,
      });
      return;
    }
    let alive = true;
    setLoadingCounts(true);
    const arg = allSelected ? null : selectedSubjects;
    void realActions.bankSourceCountsAction(arg).then((r) => {
      if (!alive) return;
      setLoadingCounts(false);
      if (r.ok && r.data) setCounts(r.data);
    });
    return () => { alive = false; };
  }, [allSelected, selectedSubjects]);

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

  function toggleSubject(subject: string) {
    setSelectedSubjects((prev) =>
      prev.includes(subject) ? prev.filter((s) => s !== subject) : [...prev, subject],
    );
  }

  function startSet() {
    if (selectedSubjects.length === 0) return;
    const params = new URLSearchParams();
    params.set('custom', '1');
    if (!allSelected) params.set('subjects', selectedSubjects.join(','));
    params.set('sources', sources.join(','));
    params.set('difficulty', difficulty);
    params.set('limit', String(limit));
    router.push(`/bank/practice?${params.toString()}`);
  }

  const noSubjects = selectedSubjects.length === 0;
  // Sources overlap (a question can be both wrong and due this week), so with several picked the
  // sum is a ceiling, not an exact count. One source, or All, gives the exact number.
  const sourceSum = counts ? sources.reduce((n, id) => n + (counts[id] ?? 0), 0) : null;
  const exact = sources.length === 1;
  const available = sourceSum === null ? null : Math.min(limit, sourceSum);
  const noneMatch = available === 0;
  const startLabel = noSubjects
    ? 'Pick at least one subject'
    : available === null
      ? `Start set (up to ${limit})`
      : noneMatch
        ? 'No questions match'
        : exact && difficulty === 'any'
          ? `Start set of ${available}`
          : `Start set (up to ${available})`;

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
                  {n !== null ? <span className="ui-num">({n})</span> : null}
                </button>
              );
            })}
          </div>
        </div>

        <div className="student-section">
          <p className="ui-small"><strong>Difficulty</strong></p>
          <div className="student-chips" role="radiogroup" aria-label="Difficulty">
            {DIFFICULTIES.map((d) => (
              <button
                key={d.id}
                type="button"
                role="radio"
                className="ui-chip"
                aria-checked={difficulty === d.id}
                aria-pressed={difficulty === d.id}
                onClick={() => setDifficulty(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <p className="ui-small student-muted">
            Easy &gt;70%, Medium 50–70%, Hard &lt;50% on student first attempts (questions with 50+ attempts).
          </p>
        </div>

        <div className="student-section">
          <p className="ui-small"><strong>Length</strong></p>
          <div className="student-chips" role="radiogroup" aria-label="Number of questions">
            {COUNTS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                className="ui-chip ui-num"
                aria-checked={limit === c}
                aria-pressed={limit === c}
                onClick={() => setLimit(c)}
              >
                {c}
              </button>
            ))}
          </div>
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
                <span className="ui-num">({s.total})</span>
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
