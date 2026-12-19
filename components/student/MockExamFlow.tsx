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
import { CalibrationGauge, ExamStructureDiagram, ProgressRing, TimelineBar } from '../svg/Charts';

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

const PALETTE_STATE_LABEL: Record<PaletteState, string> = {
  unvisited: 'not answered',
  answered: 'answered',
  marked: 'marked for review',
  'answered+marked': 'answered and marked for review',
};

function getPaletteSymbol(state: PaletteState): string {
  switch (state) {
    case 'answered+marked':
      return '#omr-answered-marked';
    case 'marked':
      return '#omr-marked';
    case 'answered':
      return '#omr-answered';
    case 'unvisited':
    default:
      return '#omr-unvisited';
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
          <p className="home-muted mock-lead">
            Timed practice simulation with locked section progression. Once you submit a section
            or its timer expires, you cannot reopen it.
          </p>
        </header>

        <div className="home-paper student-stack mock-card">
          <h2 className="home-h3">Choose exam profile</h2>

          <div
            role="radiogroup"
            aria-label="Exam profile"
            className="mock-profile-grid"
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
                  className={isSelected ? 'ui-btn ui-btn--primary mock-profile-btn' : 'ui-btn ui-btn--secondary mock-profile-btn'}
                >
                  <strong>{profile.shortLabel}</strong>
                  <span className="mock-profile-btn__meta">
                    {profile.sectionCount} locked sections · {profile.sectionDurationMinutes} min /
                    section
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mock-diagram-wrap">
            <ExamStructureDiagram exam={selectedProfile} width={300} height={48} />
          </div>

          <p className="home-muted mock-note">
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
    const lowTime = remainingMs / Math.max(1, activeSection.durationMs) < 0.1;

    return (
      <section className="student-stack">
        <header className="home-paper home-row mock-active-head">
          <div>
            <strong>
              {session.profile.label} · {activeSection.label} of {session.sections.length}
            </strong>
            <span className="home-muted mock-active-meta">
              Q {posInSection} of {sectionLen}
              {item.subject ? ` · ${item.subject}` : ''}
            </span>
          </div>
          <div className="mock-timer">
            <ProgressRing
              value={remainingMs}
              max={Math.max(1, activeSection.durationMs)}
              size={32}
              strokeWidth={3}
              tone="blue"
              label={`Section time remaining ${formatCountdown(remainingMs)}`}
            />
            <div
              className={lowTime ? 'ui-num mock-timer__val mock-timer__val--low' : 'ui-num mock-timer__val'}
              aria-live="off"
            >
              {formatCountdown(remainingMs)}
            </div>
          </div>
        </header>

        <div className="home-paper student-stack mock-card">
          <p className="mock-stem">{item.stem}</p>

          <div
            role={item.selectionKind === 'multiple' ? 'group' : 'radiogroup'}
            aria-label="Answer options"
            className="mock-options"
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
                  className={isSelected ? 'ui-btn ui-btn--primary mock-option-btn' : 'ui-btn ui-btn--secondary mock-option-btn'}
                >
                  <strong>{LETTERS[idx] ?? idx + 1}.</strong>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>

          <div className="home-row mock-controls-row">
            <div className="mock-controls-group">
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

            <div className="mock-controls-group">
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

        <div className="home-paper student-stack mock-card--compact">
          <div className="home-row mock-controls-row">
            <h2 className="home-h3">
              {activeSection.label} palette (locked sections cannot be reopened)
            </h2>
            <div className="home-muted mock-palette-legend">
              <span>Blue: answered</span>
              <span>Dark corner: marked</span>
              <span>Blue with a white corner: answered &amp; marked</span>
            </div>
          </div>

          <div className="mock-palette-grid">
            {activeSection.itemIndices.map((idx, localPos) => {
              const state = getPaletteState(session, idx);
              const isAnswered = state === 'answered' || state === 'answered+marked';
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleJumpToQuestion(idx)}
                  aria-label={`Question ${localPos + 1}: ${PALETTE_STATE_LABEL[state]}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={isAnswered ? 'omr-palette-tile omr-palette-tile--answered' : 'omr-palette-tile'}
                >
                  <svg
                    width={44}
                    height={44}
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                    focusable="false"
                    className="mock-palette-svg"
                  >
                    <use href={getPaletteSymbol(state)} />
                    {isCurrent ? <use href="#omr-current" /> : null}
                  </svg>
                  <span className="omr-palette-tile__num">{localPos + 1}</span>
                </button>
              );
            })}
          </div>

          <div className="home-row mock-controls-row">
            {!confirmSubmit ? (
              <button
                type="button"
                className="ui-btn ui-btn--primary"
                onClick={() => setConfirmSubmit(true)}
              >
                {isLastSection ? 'Finish mock' : `Submit ${activeSection.label}`}
              </button>
            ) : (
              <div className="mock-controls-group">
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
        <header className="home-row mock-results-head">
          <div>
            <h1 className="student-h1">{session.profile.label} Simulation Results</h1>
            <p className="home-muted mock-results-sub">
              Average time per question: <strong>{formatDuration(score.avgTimeMs)}</strong> · Total
              time: <strong>{formatDuration(score.totalTimeMs)}</strong>
            </p>
          </div>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={handleReset}>
            Run another simulation
          </button>
        </header>

        <div className="home-paper mock-kpi-grid">
          <div>
            <p className="home-muted mock-kpi__label">Net score</p>
            <p className="ui-num mock-kpi__val mock-kpi__val--net">
              {formatMarks(score.rawScore)} / {formatMarks(score.maxScore)}
            </p>
          </div>
          <div>
            <p className="home-muted mock-kpi__label">Marks gained</p>
            <p className="ui-num mock-kpi__val mock-kpi__val--ok">
              +{formatMarks(score.marksGained)} ({score.correct} right)
            </p>
          </div>
          <div>
            <p className="home-muted mock-kpi__label">Lost to negative marking</p>
            <p className="ui-num mock-kpi__val mock-kpi__val--pen">
              -{formatMarks(score.marksLostNegative)} ({score.incorrect} wrong)
            </p>
          </div>
          <div>
            <p className="home-muted mock-kpi__label">Skipped (left on table)</p>
            <p className="ui-num mock-kpi__val">
              {formatMarks(score.marksLeftUnanswered)} ({score.unanswered} skipped)
            </p>
          </div>
        </div>

        <div className="home-paper student-stack mock-card">
          <TimelineBar
            segments={[
              { frac: score.correct, tone: 'ok' },
              { frac: score.incorrect, tone: 'pen-hatch' },
              { frac: score.unanswered, tone: 'line' },
            ]}
            height={16}
            label={`Score breakdown: ${score.correct} right, ${score.incorrect} wrong, ${score.unanswered} skipped`}
          />
          <h2 className="home-h2 mock-breakdown-title">Per-subject breakdown</h2>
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
                    <td className="msheet-num ui-num">
                      <div className="mock-net-cell">
                        <CalibrationGauge
                          gainMarks={Math.max(0, row.correct * session.profile.marksCorrect)}
                          penaltyMarks={Math.max(0, row.incorrect * Math.abs(session.profile.marksWrong))}
                          width={72}
                          height={18}
                          compact
                        />
                        <span>{formatMarks(row.netMarks)}</span>
                      </div>
                    </td>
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
