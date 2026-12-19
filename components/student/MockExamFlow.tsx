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
import { OptionButton, RadioGroup, useAnnouncer } from '../ui';

export interface MockExamFlowProps {
  items: MockItem[];
  defaultProfile?: MockProfileId;
  answerKeyByItemId?: MockAnswerKey;
}

type FlowPhase = 'pre-start' | 'active' | 'results';
type PaletteState = 'unvisited' | 'answered' | 'marked' | 'answered+marked';

const PROFILE_ORDER: readonly MockProfileId[] = ['neet-pg', 'ini-cet'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const FIVE_MIN_MS = 5 * 60 * 1000;
const ONE_MIN_MS = 60 * 1000;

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
  const { announceAssertive, announcePolite } = useAnnouncer();
  const [selectedProfile, setSelectedProfile] = useState<MockProfileId>(defaultProfile);
  const [phase, setPhase] = useState<FlowPhase>('pre-start');
  const [session, setSession] = useState<MockSession | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [confirmSubmit, setConfirmSubmit] = useState<boolean>(false);

  const questionEnteredAtRef = useRef<number>(Date.now());
  const prevRemainingMsRef = useRef<number>(0);
  const announcedMilestonesRef = useRef<Set<number>>(new Set());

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
    if (phase !== 'active' || !activeSection) return;
    announcedMilestonesRef.current.clear();
    prevRemainingMsRef.current = activeSection.durationMs;
  }, [phase, activeSection]);

  useEffect(() => {
    if (phase !== 'active' || !activeSection) return;
    const prev = prevRemainingMsRef.current;
    prevRemainingMsRef.current = remainingMs;
    if (
      prev > FIVE_MIN_MS &&
      remainingMs <= FIVE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(FIVE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(FIVE_MIN_MS);
      announcePolite('5 minutes remaining in this section.');
    } else if (
      prev > ONE_MIN_MS &&
      remainingMs <= ONE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(ONE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(ONE_MIN_MS);
      announcePolite('1 minute remaining in this section.');
    }
  }, [phase, activeSection, remainingMs, announcePolite]);

  useEffect(() => {
    if (phase === 'active' && session && activeSection && remainingMs === 0) {
      const nextSection = session.sections[session.activeSectionIndex + 1];
      if (nextSection) {
        announceAssertive(
          `Time expired. ${activeSection.label} is locked. Moving to ${nextSection.label}.`,
        );
      } else {
        announceAssertive('Time expired. Mock exam submitted automatically.');
      }
      handleAdvanceSection();
    }
  }, [phase, session, activeSection, remainingMs, handleAdvanceSection, announceAssertive]);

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

          <RadioGroup
            options={PROFILE_ORDER}
            value={selectedProfile}
            onChange={setSelectedProfile}
            aria-label="Exam profile"
            className="onboard__choices"
          >
            {({ option: profileId, checked: isSelected, optionProps }) => {
              const profile = MOCK_PROFILES[profileId];
              return (
                <button
                  key={profile.id}
                  type="button"
                  {...optionProps}
                  className="onboard-card"
                  data-selected={isSelected ? 'true' : undefined}
                >
                  <span className="onboard-card__title">{profile.shortLabel}</span>
                  <span className="onboard-card__meta">
                    {profile.sectionCount} locked sections · {profile.sectionDurationMinutes} min /
                    section
                  </span>
                </button>
              );
            }}
          </RadioGroup>

          <div style={{ margin: '4px 0' }}>
            <ExamStructureDiagram exam={selectedProfile} width={300} height={48} />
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
    const lowTime = remainingMs / Math.max(1, activeSection.durationMs) < 0.1;

    return (
      <section className="student-stack">
        <header
          className="home-paper home-row"
          style={{ flexWrap: 'wrap', gap: 12, padding: '0.9rem 1.1rem' }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '4px 10px' }}>
            <h1 style={{ margin: 0, fontSize: 'inherit', lineHeight: 'inherit', fontWeight: 700 }}>
              {session.profile.label} · {activeSection.label} of {session.sections.length}
            </h1>
            <span className="home-muted">
              Q {posInSection} of {sectionLen}
              {item.subject ? ` · ${item.subject}` : ''}
            </span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ProgressRing
              value={remainingMs}
              max={Math.max(1, activeSection.durationMs)}
              size={32}
              strokeWidth={3}
              tone="blue"
              label={`Section time remaining ${formatCountdown(remainingMs)}`}
            />
            <div className="ui-num" aria-live="off" style={{ fontWeight: lowTime ? 800 : 700, fontSize: '1.05rem' }}>
              {formatCountdown(remainingMs)}
            </div>
          </div>
        </header>

        <div className="home-paper student-stack" style={{ padding: '1.25rem' }}>
          <p style={{ margin: 0, lineHeight: 1.6, fontSize: '1.02rem' }}>{item.stem}</p>

          {item.selectionKind === 'multiple' ? (
            <div
              role="group"
              aria-label="Answer options"
              className="student-options"
            >
              {item.options.map((opt, idx) => {
                const isSelected = selected.includes(idx);
                return (
                  <OptionButton
                    key={idx}
                    letter={LETTERS[idx] ?? String(idx + 1)}
                    state={isSelected ? 'selected' : 'idle'}
                    role="checkbox"
                    aria-checked={isSelected}
                    onClick={() => handleSelectOption(idx)}
                  >
                    {opt}
                  </OptionButton>
                );
              })}
            </div>
          ) : (
            <RadioGroup
              options={item.options.map((_, idx) => idx)}
              value={selected[0] ?? null}
              onChange={handleSelectOption}
              aria-label="Answer options"
              className="student-options"
            >
              {({ option: idx, checked: isSelected, optionProps }) => (
                <OptionButton
                  key={idx}
                  {...optionProps}
                  letter={LETTERS[idx] ?? String(idx + 1)}
                  state={isSelected ? 'selected' : 'idle'}
                >
                  {item.options[idx]}
                </OptionButton>
              )}
            </RadioGroup>
          )}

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
            <div style={{ display: 'inline-flex', gap: 10, fontSize: '0.875rem' }} className="home-muted">
              <span>Blue: answered</span>
              <span>Dark corner: marked</span>
              <span>Blue with a white corner: answered &amp; marked</span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(44px, 1fr))',
              gap: 6,
            }}
          >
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
                    style={{ position: 'absolute', inset: 0 }}
                  >
                    <use href={getPaletteSymbol(state)} />
                    {isCurrent ? <use href="#omr-current" /> : null}
                  </svg>
                  <span className="omr-palette-tile__num">{localPos + 1}</span>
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
            <p className="ui-num" style={{ margin: '4px 0 0', fontSize: '1.25rem', fontWeight: 700, color: 'var(--ok)' }}>
              +{formatMarks(score.marksGained)} ({score.correct} right)
            </p>
          </div>
          <div>
            <p className="home-muted" style={{ margin: 0, fontSize: '0.82rem' }}>Lost to negative marking</p>
            <p className="ui-num" style={{ margin: '4px 0 0', fontSize: '1.25rem', fontWeight: 700, color: 'var(--pen)' }}>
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

        <div className="home-paper student-stack" style={{ padding: '1.25rem' }}>
          <TimelineBar
            segments={[
              { frac: score.correct, tone: 'ok' },
              { frac: score.incorrect, tone: 'pen-hatch' },
              { frac: score.unanswered, tone: 'line' },
            ]}
            height={16}
            label={`Score breakdown: ${score.correct} right, ${score.incorrect} wrong, ${score.unanswered} skipped`}
          />
          <h2 className="home-h2" style={{ marginBottom: 4 }}>Per-subject breakdown</h2>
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
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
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
