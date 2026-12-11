'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MOCK_PROFILES,
  advanceSection,
  clearMockAnswer,
  createMockSession,
  markQuestionVisited,
  recordQuestionTime,
  scoreMockSession,
  selectMockAnswer,
  toggleMarkForReview,
  type MockAnswerKey,
  type MockItem,
  type MockProfileId,
  type MockSession,
} from '../../lib/mock-exam';

export interface MockExamFlowProps {
  items: MockItem[];
  defaultProfile?: MockProfileId;
  answerKeyByItemId?: MockAnswerKey;
}

type FlowPhase = 'pre-start' | 'active' | 'results';
type PaletteState = 'unvisited' | 'answered' | 'marked' | 'answered+marked';

const PROFILE_ORDER: readonly MockProfileId[] = ['neet-pg', 'ini-cet'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

function formatMarks(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function getPaletteState(session: MockSession, index: number): PaletteState {
  const hasAnswer = (session.responses[index]?.length ?? 0) > 0;
  const isMarked = Boolean(session.markedForReview[index]);
  if (hasAnswer && isMarked) return 'answered+marked';
  if (isMarked) return 'marked';
  if (hasAnswer) return 'answered';
  return 'unvisited';
}

function getPaletteColors(state: PaletteState, isCurrent: boolean): {
  background: string;
  color: string;
  border: string;
} {
  const ring = isCurrent ? '2px solid var(--ink, #0f172a)' : '1px solid var(--border, #cbd5e1)';
  switch (state) {
    case 'answered+marked':
      return { background: '#7c3aed', color: '#ffffff', border: ring };
    case 'marked':
      return { background: '#f59e0b', color: '#0f172a', border: ring };
    case 'answered':
      return { background: 'var(--ok, #16a34a)', color: '#ffffff', border: ring };
    case 'unvisited':
    default:
      return { background: 'var(--surface, #f8fafc)', color: 'var(--ink, #334155)', border: ring };
  }
}

export function MockExamFlow({
  items,
  defaultProfile = 'neet-pg',
  answerKeyByItemId,
}: MockExamFlowProps) {
  const [selectedProfile, setSelectedProfile] = useState<MockProfileId>(defaultProfile);
  const [phase, setPhase] = useState<FlowPhase>('pre-start');
  const [session, setSession] = useState<MockSession | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [confirmSubmit, setConfirmSubmit] = useState<boolean>(false);

  const questionEnteredAtRef = useRef<number>(Date.now());

  const activeSection = useMemo(() => {
    if (!session || session.completed) return null;
    return session.sections[session.activeSectionIndex] ?? null;
  }, [session]);

  const flushCurrentQuestionTime = useCallback(
    (targetSession: MockSession, questionIndex: number): MockSession => {
      const now = Date.now();
      const elapsed = now - questionEnteredAtRef.current;
      questionEnteredAtRef.current = now;
      return recordQuestionTime(targetSession, questionIndex, elapsed);
    },
    []
  );

  const handleStartMock = useCallback(() => {
    if (items.length === 0) return;
    const nextSession = createMockSession(selectedProfile, items);
    const firstSection = nextSession.sections[0];
    setSession(nextSession);
    setCurrentIndex(firstSection ? firstSection.startIndex : 0);
    setRemainingMs(firstSection ? firstSection.durationMs : 0);
    setConfirmSubmit(false);
    questionEnteredAtRef.current = Date.now();
    setPhase(nextSession.completed ? 'results' : 'active');
  }, [items, selectedProfile]);

  const handleJumpToQuestion = useCallback(
    (targetIndex: number) => {
      setSession((prev) => {
        if (!prev) return prev;
        const withTime = flushCurrentQuestionTime(prev, currentIndex);
        return markQuestionVisited(withTime, targetIndex);
      });
      setCurrentIndex(targetIndex);
      setConfirmSubmit(false);
    },
    [currentIndex, flushCurrentQuestionTime]
  );

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      setSession((prev) => (prev ? selectMockAnswer(prev, currentIndex, optionIndex) : prev));
    },
    [currentIndex]
  );

  const handleClearResponse = useCallback(() => {
    setSession((prev) => (prev ? clearMockAnswer(prev, currentIndex) : prev));
  }, [currentIndex]);

  const handleToggleMark = useCallback(() => {
    setSession((prev) => (prev ? toggleMarkForReview(prev, currentIndex) : prev));
  }, [currentIndex]);

  const handleAdvanceSection = useCallback(() => {
    setSession((prev) => {
      if (!prev || prev.completed) return prev;
      const withTime = flushCurrentQuestionTime(prev, currentIndex);
      const advanced = advanceSection(withTime);
      if (advanced.completed) {
        setPhase('results');
        setRemainingMs(0);
      } else {
        const nextSection = advanced.sections[advanced.activeSectionIndex];
        setCurrentIndex(nextSection.startIndex);
        setRemainingMs(nextSection.durationMs);
      }
      setConfirmSubmit(false);
      return advanced;
    });
  }, [currentIndex, flushCurrentQuestionTime]);

  useEffect(() => {
    if (phase !== 'active' || !activeSection) return undefined;
    const timer = window.setInterval(() => {
      setRemainingMs((prev) => Math.max(0, prev - 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, activeSection]);

  useEffect(() => {
    if (phase === 'active' && activeSection && remainingMs === 0) {
      handleAdvanceSection();
    }
  }, [phase, activeSection, remainingMs, handleAdvanceSection]);

  const handleReset = useCallback(() => {
    setSession(null);
    setCurrentIndex(0);
    setRemainingMs(0);
    setConfirmSubmit(false);
    setPhase('pre-start');
  }, []);

  const score = useMemo(() => {
    if (phase !== 'results' || !session) return null;
    return scoreMockSession(session, answerKeyByItemId);
  }, [phase, session, answerKeyByItemId]);

  if (phase === 'pre-start') {
    const chosenProfile = MOCK_PROFILES[selectedProfile];
    const previewSession = createMockSession(selectedProfile, items);

    return (
      <section className="student-stack">
        <header>
          <h1 className="student-h1">Timed Mock Exam</h1>
          <p className="home-muted" style={{ marginTop: '0.5rem' }}>
            Timed practice simulation with locked section progression. Once you submit a section
            or its timer expires, you cannot reopen it.
          </p>
        </header>

        <div className="home-paper student-stack" style={{ padding: '1.25rem' }}>
          <h2 className="home-h3">Choose exam profile</h2>

          <div
            role="radiogroup"
            aria-label="Exam profile"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '0.75rem',
            }}
          >
            {PROFILE_ORDER.map((profileId) => {
              const profile = MOCK_PROFILES[profileId];
              const isSelected = selectedProfile === profileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSelectedProfile(profile.id)}
                  className={isSelected ? 'ui-btn ui-btn--primary' : 'ui-btn ui-btn--secondary'}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '0.25rem',
                    padding: '0.9rem 1rem',
                    textAlign: 'left',
                  }}
                >
                  <strong>{profile.shortLabel}</strong>
                  <span style={{ fontSize: '0.85rem', opacity: 0.9 }}>
                    {profile.sectionCount} locked sections · {profile.sectionDurationMinutes} min /
                    section
                  </span>
                </button>
              );
            })}
          </div>

          <p className="home-muted" style={{ margin: 0 }}>
            {items.length === 0 ? (
              'No mock questions are available in this pool yet.'
            ) : (
              <>
                Ready with <strong>{items.length}</strong>{' '}
                {items.length === 1 ? 'question' : 'questions'} across{' '}
                <strong>{previewSession.sections.length}</strong> locked{' '}
                {previewSession.sections.length === 1 ? 'section' : 'sections'}
                {previewSession.isScaled
                  ? ` (proportionally scaled from ${chosenProfile.totalQuestions} questions).`
                  : '.'}
              </>
            )}
          </p>

          <div>
            <button
              type="button"
              className="ui-btn ui-btn--primary"
              disabled={items.length === 0}
              onClick={handleStartMock}
            >
              Start {chosenProfile.label} simulation
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (phase === 'active' && session && activeSection) {
    const item = session.items[currentIndex];
    const selected = session.responses[currentIndex] ?? [];
    const isMarked = Boolean(session.markedForReview[currentIndex]);
    const isLastSection = session.activeSectionIndex === session.sections.length - 1;
    const posInSection = currentIndex - activeSection.startIndex + 1;
    const sectionLen = activeSection.itemIndices.length;

    return (
      <section className="student-stack">
        <header
          className="home-paper home-row"
          style={{ flexWrap: 'wrap', gap: 12, padding: '0.9rem 1.1rem' }}
        >
          <div>
            <strong>
              {session.profile.label} · {activeSection.label} of {session.sections.length}
            </strong>
            <span className="home-muted" style={{ marginLeft: 10 }}>
              Q {posInSection} of {sectionLen}
              {item.subject ? ` · ${item.subject}` : ''}
            </span>
          </div>
          <div className="ui-num" aria-live="off" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
            {formatCountdown(remainingMs)}
          </div>
        </header>

        <div className="home-paper student-stack" style={{ padding: '1.25rem' }}>
          <p style={{ margin: 0, lineHeight: 1.6, fontSize: '1.02rem' }}>{item.stem}</p>

          <div
            role={item.selectionKind === 'multiple' ? 'group' : 'radiogroup'}
            aria-label="Answer options"
            style={{ display: 'grid', gap: 10 }}
          >
            {item.options.map((opt, idx) => {
              const isSelected = selected.includes(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  role={item.selectionKind === 'multiple' ? 'checkbox' : 'radio'}
                  aria-checked={isSelected}
                  onClick={() => handleSelectOption(idx)}
                  className={isSelected ? 'ui-btn ui-btn--primary' : 'ui-btn ui-btn--secondary'}
                  style={{
                    justifyContent: 'flex-start',
                    textAlign: 'left',
                    padding: '0.75rem 1rem',
                    gap: 10,
                  }}
                >
                  <strong>{LETTERS[idx] ?? idx + 1}.</strong>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          <div className="home-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ui-btn ui-btn--secondary"
                aria-pressed={isMarked}
                onClick={handleToggleMark}
              >
                {isMarked ? 'Marked for review' : 'Mark for review'}
              </button>
              <button
                type="button"
                className="ui-btn ui-btn--secondary"
                disabled={selected.length === 0}
                onClick={handleClearResponse}
              >
                Clear response
              </button>
            </div>

            <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ui-btn ui-btn--secondary"
                disabled={currentIndex <= activeSection.startIndex}
                onClick={() => handleJumpToQuestion(currentIndex - 1)}
              >
                Previous
              </button>
              <button
                type="button"
                className="ui-btn ui-btn--secondary"
                disabled={currentIndex >= activeSection.endIndex - 1}
                onClick={() => handleJumpToQuestion(currentIndex + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>

        <div className="home-paper student-stack" style={{ padding: '1rem 1.25rem' }}>
          <div className="home-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <h2 className="home-h3">
              {activeSection.label} palette (locked sections cannot be reopened)
            </h2>
            <div style={{ display: 'inline-flex', gap: 10, fontSize: '0.8rem' }} className="home-muted">
              <span>Green: answered</span>
              <span>Amber: marked</span>
              <span>Purple: answered + marked</span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(38px, 1fr))',
              gap: 6,
            }}
          >
            {activeSection.itemIndices.map((idx, localPos) => {
              const state = getPaletteState(session, idx);
              const colors = getPaletteColors(state, idx === currentIndex);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleJumpToQuestion(idx)}
                  aria-label={`Question ${localPos + 1}: ${state}`}
                  style={{
                    height: 36,
                    borderRadius: 6,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: colors.background,
                    color: colors.color,
                    border: colors.border,
                  }}
                >
                  {localPos + 1}
                </button>
              );
            })}
          </div>

          <div className="home-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {!confirmSubmit ? (
              <button
                type="button"
                className="ui-btn ui-btn--primary"
                onClick={() => setConfirmSubmit(true)}
              >
                {isLastSection ? 'Finish mock' : `Submit ${activeSection.label}`}
              </button>
            ) : (
              <div style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="home-muted">
                  Lock {activeSection.label} permanently?
                </span>
                <button
                  type="button"
                  className="ui-btn ui-btn--primary"
                  onClick={handleAdvanceSection}
                >
                  Yes, {isLastSection ? 'finish mock' : 'lock & continue'}
                </button>
                <button
                  type="button"
                  className="ui-btn ui-btn--secondary"
                  onClick={() => setConfirmSubmit(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  if (phase === 'results' && session && score) {
    return (
      <section className="student-stack">
        <header className="home-row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="student-h1">{session.profile.label} Simulation Results</h1>
            <p className="home-muted" style={{ marginTop: 4 }}>
              Average time per question: <strong>{formatDuration(score.avgTimeMs)}</strong> · Total
              time: <strong>{formatDuration(score.totalTimeMs)}</strong>
            </p>
          </div>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={handleReset}>
            Run another simulation
          </button>
        </header>

        <div
          className="home-paper"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 12,
            padding: '1.25rem',
          }}
        >
          <div>
            <p className="home-muted" style={{ margin: 0, fontSize: '0.82rem' }}>Net score</p>
            <p className="ui-num" style={{ margin: '4px 0 0', fontSize: '1.5rem', fontWeight: 700 }}>
              {formatMarks(score.rawScore)} / {formatMarks(score.maxScore)}
            </p>
          </div>
          <div>
            <p className="home-muted" style={{ margin: 0, fontSize: '0.82rem' }}>Marks gained</p>
            <p className="ui-num" style={{ margin: '4px 0 0', fontSize: '1.25rem', fontWeight: 700, color: 'var(--ok, #16a34a)' }}>
              +{formatMarks(score.marksGained)} ({score.correct} right)
            </p>
          </div>
          <div>
            <p className="home-muted" style={{ margin: 0, fontSize: '0.82rem' }}>Lost to negative marking</p>
            <p className="ui-num" style={{ margin: '4px 0 0', fontSize: '1.25rem', fontWeight: 700, color: 'var(--pen, #dc2626)' }}>
              -{formatMarks(score.marksLostNegative)} ({score.incorrect} wrong)
            </p>
          </div>
          <div>
            <p className="home-muted" style={{ margin: 0, fontSize: '0.82rem' }}>Skipped (left on table)</p>
            <p className="ui-num" style={{ margin: '4px 0 0', fontSize: '1.25rem', fontWeight: 700 }}>
              {formatMarks(score.marksLeftUnanswered)} ({score.unanswered} skipped)
            </p>
          </div>
        </div>

        <div className="home-paper" style={{ padding: '1.25rem' }}>
          <h2 className="home-h2" style={{ marginBottom: 12 }}>Per-subject breakdown</h2>
          <div className="msheet-table-wrap">
            <table className="msheet-table">
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col" className="msheet-num">Right</th>
                  <th scope="col" className="msheet-num">Wrong</th>
                  <th scope="col" className="msheet-num">Skipped</th>
                  <th scope="col" className="msheet-num">Net marks</th>
                </tr>
              </thead>
              <tbody>
                {score.bySubject.map((row) => (
                  <tr key={row.subject}>
                    <th scope="row">{row.subject}</th>
                    <td className="msheet-num ui-num">{row.correct}</td>
                    <td className="msheet-num ui-num">{row.incorrect}</td>
                    <td className="msheet-num ui-num">{row.unanswered}</td>
                    <td className="msheet-num ui-num">{formatMarks(row.netMarks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    );
  }

  return null;
}

export default MockExamFlow;
