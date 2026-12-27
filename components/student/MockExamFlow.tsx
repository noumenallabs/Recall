"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
} from "../../lib/mock-exam";
import {
  applyOptionElimination,
  clearMockSessionAnnotations,
  readMockAnnotations,
  writeMockAnnotations,
  type MockItemAnnotations,
  type TextRange,
} from "../../lib/question-tools";
import {
  CalibrationGauge,
  ExamStructureDiagram,
  ProgressRing,
  TimelineBar,
} from "../svg/Charts";
import { OptionButton } from "../ui/OptionButton";
import { RadioGroup } from "../ui/RadioGroup";
import { useAnnouncer } from "../ui/LiveRegion";
import { ExamTools } from "./ExamTools";
import { HighlightableStem } from "./HighlightableStem";

export interface MockExamFlowProps {
  items: MockItem[];
  defaultProfile?: MockProfileId;
  answerKeyByItemId?: MockAnswerKey;
}

type FlowPhase = "pre-start" | "active" | "results";
type PaletteState = "unvisited" | "answered" | "marked" | "answered+marked";

const PROFILE_ORDER: readonly MockProfileId[] = ["neet-pg", "ini-cet"];
const LETTERS = ["A", "B", "C", "D", "E", "F"];
const FIVE_MIN_MS = 5 * 60 * 1000;
const ONE_MIN_MS = 60 * 1000;

function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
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
  if (hasAnswer && isMarked) return "answered+marked";
  if (isMarked) return "marked";
  if (hasAnswer) return "answered";
  return "unvisited";
}

const PALETTE_STATE_LABEL: Record<PaletteState, string> = {
  unvisited: "not answered",
  answered: "answered",
  marked: "marked for review",
  "answered+marked": "answered and marked for review",
};

function getPaletteSymbol(state: PaletteState): string {
  switch (state) {
    case "answered+marked":
      return "#omr-answered-marked";
    case "marked":
      return "#omr-marked";
    case "answered":
      return "#omr-answered";
    case "unvisited":
    default:
      return "#omr-unvisited";
  }
}

export function MockExamFlow({
  items,
  defaultProfile = "neet-pg",
  answerKeyByItemId,
}: MockExamFlowProps) {
  const { announceAssertive, announcePolite } = useAnnouncer();
  const [selectedProfile, setSelectedProfile] =
    useState<MockProfileId>(defaultProfile);
  const [phase, setPhase] = useState<FlowPhase>("pre-start");
  const [session, setSession] = useState<MockSession | null>(null);
  const [sessionId, setSessionId] = useState<string>("");
  const [annotations, setAnnotations] = useState<MockItemAnnotations>({
    eliminated: [],
    highlights: [],
  });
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
    [],
  );

  const handleStartMock = useCallback(() => {
    if (items.length === 0) return;
    const nextSession = createMockSession(selectedProfile, items);
    const nextSessionId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `mock-${Date.now()}`;
    const firstSection = nextSession.sections[0];
    setSessionId(nextSessionId);
    setAnnotations({ eliminated: [], highlights: [] });
    setSession(nextSession);
    setCurrentIndex(firstSection ? firstSection.startIndex : 0);
    setRemainingMs(firstSection ? firstSection.durationMs : 0);
    setConfirmSubmit(false);
    questionEnteredAtRef.current = Date.now();
    setPhase(nextSession.completed ? "results" : "active");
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
    [currentIndex, flushCurrentQuestionTime],
  );

  const activeItem = session ? (session.items[currentIndex] ?? null) : null;

  useEffect(() => {
    if (
      phase !== "active" ||
      !sessionId ||
      !activeItem ||
      typeof window === "undefined"
    ) {
      setAnnotations({ eliminated: [], highlights: [] });
      return;
    }
    setAnnotations(
      readMockAnnotations(
        window.sessionStorage,
        sessionId,
        activeItem.itemId,
        activeItem.stem.length,
      ),
    );
  }, [phase, sessionId, activeItem?.itemId, activeItem?.stem.length]);

  const persistAnnotations = useCallback(
    (next: MockItemAnnotations) => {
      setAnnotations(next);
      if (sessionId && activeItem && typeof window !== "undefined") {
        writeMockAnnotations(
          window.sessionStorage,
          sessionId,
          activeItem.itemId,
          next,
        );
      }
    },
    [activeItem, sessionId],
  );

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      setSession((prev) =>
        prev ? selectMockAnswer(prev, currentIndex, optionIndex) : prev,
      );
      if (annotations.eliminated.includes(optionIndex)) {
        persistAnnotations({
          ...annotations,
          eliminated: annotations.eliminated.filter(
            (idx) => idx !== optionIndex,
          ),
        });
      }
    },
    [annotations, currentIndex, persistAnnotations],
  );

  const handleToggleEliminate = useCallback(
    (optionIndex: number) => {
      const currentSelected = session?.responses[currentIndex] ?? [];
      const next = applyOptionElimination(
        currentSelected,
        annotations.eliminated,
        optionIndex,
      );
      persistAnnotations({ ...annotations, eliminated: next.eliminated });
      if (next.selected.length !== currentSelected.length) {
        setSession((prev) => {
          if (!prev) return prev;
          const item = prev.items[currentIndex];
          if (item?.selectionKind === "multiple") {
            return selectMockAnswer(prev, currentIndex, optionIndex);
          }
          return clearMockAnswer(prev, currentIndex);
        });
      }
    },
    [annotations, currentIndex, persistAnnotations, session],
  );

  const handleChangeHighlights = useCallback(
    (nextHighlights: TextRange[]) => {
      persistAnnotations({ ...annotations, highlights: nextHighlights });
    },
    [annotations, persistAnnotations],
  );

  const handleClearResponse = useCallback(() => {
    setSession((prev) => (prev ? clearMockAnswer(prev, currentIndex) : prev));
  }, [currentIndex]);

  const handleToggleMark = useCallback(() => {
    setSession((prev) =>
      prev ? toggleMarkForReview(prev, currentIndex) : prev,
    );
  }, [currentIndex]);

  const handleAdvanceSection = useCallback(() => {
    setSession((prev) => {
      if (!prev || prev.completed) return prev;
      const withTime = flushCurrentQuestionTime(prev, currentIndex);
      const advanced = advanceSection(withTime);
      if (advanced.completed) {
        if (sessionId && typeof window !== "undefined") {
          clearMockSessionAnnotations(window.sessionStorage, sessionId);
        }
        setAnnotations({ eliminated: [], highlights: [] });
        setPhase("results");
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
    if (phase !== "active" || !activeSection) return undefined;
    const timer = window.setInterval(() => {
      setRemainingMs((prev) => Math.max(0, prev - 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, activeSection]);

  useEffect(() => {
    if (phase !== "active" || !activeSection) return;
    announcedMilestonesRef.current.clear();
    prevRemainingMsRef.current = activeSection.durationMs;
  }, [phase, activeSection]);

  useEffect(() => {
    if (phase !== "active" || !activeSection) return;
    const prev = prevRemainingMsRef.current;
    prevRemainingMsRef.current = remainingMs;
    if (
      prev > FIVE_MIN_MS &&
      remainingMs <= FIVE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(FIVE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(FIVE_MIN_MS);
      announcePolite("5 minutes remaining in this section.");
    } else if (
      prev > ONE_MIN_MS &&
      remainingMs <= ONE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(ONE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(ONE_MIN_MS);
      announcePolite("1 minute remaining in this section.");
    }
  }, [phase, activeSection, remainingMs, announcePolite]);

  useEffect(() => {
    if (phase === "active" && session && activeSection && remainingMs === 0) {
      const nextSection = session.sections[session.activeSectionIndex + 1];
      if (nextSection) {
        announceAssertive(
          `Time expired. ${activeSection.label} is locked. Moving to ${nextSection.label}.`,
        );
      } else {
        announceAssertive("Time expired. Mock exam submitted automatically.");
      }
      handleAdvanceSection();
    }
  }, [
    phase,
    session,
    activeSection,
    remainingMs,
    handleAdvanceSection,
    announceAssertive,
  ]);

  const handleReset = useCallback(() => {
    if (sessionId && typeof window !== "undefined") {
      clearMockSessionAnnotations(window.sessionStorage, sessionId);
    }
    setSessionId("");
    setAnnotations({ eliminated: [], highlights: [] });
    setSession(null);
    setCurrentIndex(0);
    setRemainingMs(0);
    setConfirmSubmit(false);
    setPhase("pre-start");
  }, [sessionId]);

  const score = useMemo(() => {
    if (phase !== "results" || !session) return null;
    return scoreMockSession(session, answerKeyByItemId);
  }, [phase, session, answerKeyByItemId]);

  if (phase === "pre-start") {
    const chosenProfile = MOCK_PROFILES[selectedProfile];
    const previewSession = createMockSession(selectedProfile, items);

    return (
      <section className="student-stack">
        <header>
          <h1 className="student-h1">Timed Mock Exam</h1>
          <p className="home-muted mock-lead">
            Timed practice simulation with locked section progression. Once you
            submit a section or its timer expires, you cannot reopen it.
          </p>
        </header>

        <div className="home-paper student-stack mock-card">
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
                  data-selected={isSelected ? "true" : undefined}
                >
                  <span className="onboard-card__title">
                    {profile.shortLabel}
                  </span>
                  <span className="onboard-card__meta">
                    {profile.sectionCount} locked sections ·{" "}
                    {profile.sectionDurationMinutes} min / section
                  </span>
                </button>
              );
            }}
          </RadioGroup>

          <div className="mock-diagram-wrap">
            <ExamStructureDiagram
              exam={selectedProfile}
              width={300}
              height={48}
            />
          </div>

          <p className="home-muted mock-note">
            {items.length === 0 ? (
              "No mock questions are available in this pool yet."
            ) : (
              <>
                Ready with <strong>{items.length}</strong>{" "}
                {items.length === 1 ? "question" : "questions"} across{" "}
                <strong>{previewSession.sections.length}</strong> locked{" "}
                {previewSession.sections.length === 1 ? "section" : "sections"}
                {previewSession.isScaled
                  ? ` (proportionally scaled from ${chosenProfile.totalQuestions} questions).`
                  : "."}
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

  if (phase === "active" && session && activeSection) {
    const item = session.items[currentIndex];
    const selected = session.responses[currentIndex] ?? [];
    const isMarked = Boolean(session.markedForReview[currentIndex]);
    const isLastSection =
      session.activeSectionIndex === session.sections.length - 1;
    const posInSection = currentIndex - activeSection.startIndex + 1;
    const sectionLen = activeSection.itemIndices.length;
    const lowTime = remainingMs / Math.max(1, activeSection.durationMs) < 0.1;

    return (
      <section className="student-stack">
        <header className="home-paper home-row mock-active-head">
          <div className="mock-active-title">
            <h1 className="mock-active-h1">
              {session.profile.label} · {activeSection.label} of{" "}
              {session.sections.length}
            </h1>
            <span className="home-muted">
              Q {posInSection} of {sectionLen}
              {item.subject ? ` · ${item.subject}` : ""}
            </span>
          </div>
          <div className="et-mock-controls">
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
                className={
                  lowTime
                    ? "ui-num mock-timer__val mock-timer__val--low"
                    : "ui-num mock-timer__val"
                }
                aria-live="off"
              >
                {formatCountdown(remainingMs)}
              </div>
            </div>
            <ExamTools />
          </div>
        </header>

        <div className="home-paper student-stack mock-card">
          <p className="mock-stem">
            <HighlightableStem
              stem={item.stem}
              highlights={annotations.highlights}
              onChangeHighlights={handleChangeHighlights}
            />
          </p>

          {item.selectionKind === "multiple" ? (
            <div
              role="group"
              aria-label="Answer options"
              className="student-options"
            >
              {item.options.map((opt, idx) => {
                const isSelected = selected.includes(idx);
                const isEliminated = annotations.eliminated.includes(idx);
                return (
                  <OptionButton
                    key={idx}
                    letter={LETTERS[idx] ?? String(idx + 1)}
                    state={
                      isSelected
                        ? "selected"
                        : isEliminated
                          ? "eliminated"
                          : "idle"
                    }
                    role="checkbox"
                    aria-checked={isSelected}
                    onClick={() => handleSelectOption(idx)}
                    onToggleEliminate={() => handleToggleEliminate(idx)}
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
              {({ option: idx, checked: isSelected, optionProps }) => {
                const isEliminated = annotations.eliminated.includes(idx);
                return (
                  <OptionButton
                    key={idx}
                    {...optionProps}
                    letter={LETTERS[idx] ?? String(idx + 1)}
                    state={
                      isSelected
                        ? "selected"
                        : isEliminated
                          ? "eliminated"
                          : "idle"
                    }
                    onToggleEliminate={() => handleToggleEliminate(idx)}
                  >
                    {item.options[idx]}
                  </OptionButton>
                );
              }}
            </RadioGroup>
          )}

          <div className="home-row mock-controls-row">
            <div className="mock-controls-group">
              <button
                type="button"
                className="ui-btn ui-btn--secondary"
                aria-pressed={isMarked}
                onClick={handleToggleMark}
              >
                {isMarked ? "Marked for review" : "Mark for review"}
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
              const isAnswered =
                state === "answered" || state === "answered+marked";
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleJumpToQuestion(idx)}
                  aria-label={`Question ${localPos + 1}: ${PALETTE_STATE_LABEL[state]}`}
                  aria-current={isCurrent ? "step" : undefined}
                  className={
                    isAnswered
                      ? "omr-palette-tile omr-palette-tile--answered"
                      : "omr-palette-tile"
                  }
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
                {isLastSection
                  ? "Finish mock"
                  : `Submit ${activeSection.label}`}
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
                  Yes, {isLastSection ? "finish mock" : "lock & continue"}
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

  if (phase === "results" && session && score) {
    return (
      <section className="student-stack">
        <header className="home-row mock-results-head">
          <div>
            <h1 className="student-h1">
              {session.profile.label} Simulation Results
            </h1>
            <p className="home-muted mock-results-sub">
              Average time per question:{" "}
              <strong>{formatDuration(score.avgTimeMs)}</strong> · Total time:{" "}
              <strong>{formatDuration(score.totalTimeMs)}</strong>
            </p>
          </div>
          <button
            type="button"
            className="ui-btn ui-btn--secondary"
            onClick={handleReset}
          >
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
            <p className="home-muted mock-kpi__label">
              Lost to negative marking
            </p>
            <p className="ui-num mock-kpi__val mock-kpi__val--pen">
              -{formatMarks(score.marksLostNegative)} ({score.incorrect} wrong)
            </p>
          </div>
          <div>
            <p className="home-muted mock-kpi__label">
              Skipped (left on table)
            </p>
            <p className="ui-num mock-kpi__val">
              {formatMarks(score.marksLeftUnanswered)} ({score.unanswered}{" "}
              skipped)
            </p>
          </div>
        </div>

        <div className="home-paper student-stack mock-card">
          <TimelineBar
            segments={[
              { frac: score.correct, tone: "ok" },
              { frac: score.incorrect, tone: "pen-hatch" },
              { frac: score.unanswered, tone: "line" },
            ]}
            height={16}
            label={`Score breakdown: ${score.correct} right, ${score.incorrect} wrong, ${score.unanswered} skipped`}
          />
          <h2 className="home-h2 mock-breakdown-title">
            Per-subject breakdown
          </h2>
          <div
            className="msheet-table-wrap"
            role="group"
            tabIndex={0}
            aria-label="Results, scrollable table"
          >
            <table className="msheet-table">
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col" className="msheet-num">
                    Right
                  </th>
                  <th scope="col" className="msheet-num">
                    Wrong
                  </th>
                  <th scope="col" className="msheet-num">
                    Skipped
                  </th>
                  <th scope="col" className="msheet-num">
                    Net marks
                  </th>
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
                          gainMarks={Math.max(
                            0,
                            row.correct * session.profile.marksCorrect,
                          )}
                          penaltyMarks={Math.max(
                            0,
                            row.incorrect *
                              Math.abs(session.profile.marksWrong),
                          )}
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
