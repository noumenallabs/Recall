'use client';

import {useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent} from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {ChevronDown, Clock, Timer, X} from 'lucide-react';
import {formatCountdownClock} from '../../lib/custom-runs';
import {clampElapsedMs, formatQuestionDuration} from '../../lib/pacing';
import {readShowTimerPref, subscribeReadingPrefs} from '../../lib/reading-prefs';
import type {SessionMode} from '../svg/ExamPrimitives';
import type {PaletteItem} from '../ui/Palette';
import {LazyPanelBoundary, preloadWhenOnline} from './LazyPanelBoundary';

const loadPalette = () => import('../ui/Palette').then((mod) => mod.Palette);
const loadNavSheet = () => import('../ui/Sheet').then((mod) => mod.Sheet);
const Palette = dynamic(loadPalette, {ssr: false});
const Sheet = dynamic(loadNavSheet, {ssr: false});
const ExamTools = dynamic(() => import('./ExamTools').then((mod) => mod.ExamTools));
const ReadingControlsButton = dynamic(
  () => import('./ReadingControlsButton').then((mod) => mod.ReadingControlsButton),
);

export type FocusSegmentState = 'done' | 'current' | 'todo';

export type FocusHeaderLiveTimer = {
  /** Reads the current accumulated elapsed time in ms from the caller's single source of truth. */
  readElapsedMs: () => number;
  /** True while the question is actively accumulating time. */
  running: boolean;
  /** Frozen elapsed time in ms for revealed cards (null when active or unmeasured). */
  frozenElapsedMs: number | null;
  /** Changes whenever the stopwatch should immediately re-sync (e.g. question switch or undo). */
  resetKey: string | number;
};

const NAV_SHEET_FALLBACK_FOCUS = ['.q2-header__count-trigger', 'main', '[role="main"]', 'h1'] as const;
const getServerShowTimer = () => true;

function StopwatchPill({
  elapsedMs,
  targetSeconds,
}: {
  elapsedMs?: number | null;
  targetSeconds?: number;
}) {
  const clampedElapsedMs = clampElapsedMs(elapsedMs);
  const timerLabel = clampedElapsedMs !== null ? formatQuestionDuration(clampedElapsedMs) : null;
  if (!timerLabel) return null;
  const isOvertime =
    clampedElapsedMs !== null &&
    typeof targetSeconds === 'number' &&
    targetSeconds > 0 &&
    clampedElapsedMs > targetSeconds * 1000;
  return (
    <span
      className="q2-header__timer ui-num"
      data-overtime={isOvertime ? 'true' : undefined}
      aria-label={`Question time ${timerLabel}${isOvertime ? ', over target pace' : ''}`}
    >
      <Timer size={13} strokeWidth={2} aria-hidden="true" focusable="false" />
      <span>{timerLabel}</span>
    </span>
  );
}

/**
 * Isolated 1-second stopwatch leaf so active question ticks and showTimer preference changes
 * never re-render FocusHeader, PracticeSessionShell, or QuizFlow.
 */
export function LiveStopwatchPill({
  readElapsedMs,
  running,
  frozenElapsedMs,
  resetKey,
  targetSeconds,
}: FocusHeaderLiveTimer & {targetSeconds?: number}) {
  const showTimer = useSyncExternalStore(subscribeReadingPrefs, readShowTimerPref, getServerShowTimer);
  const [displayElapsedMs, setDisplayElapsedMs] = useState<number | null>(() =>
    !running && frozenElapsedMs !== null ? clampElapsedMs(frozenElapsedMs) : clampElapsedMs(readElapsedMs()),
  );

  useEffect(() => {
    if (!showTimer) return;
    if (!running) {
      setDisplayElapsedMs(clampElapsedMs(frozenElapsedMs !== null ? frozenElapsedMs : readElapsedMs()));
      return;
    }

    const syncElapsed = () => {
      setDisplayElapsedMs(clampElapsedMs(readElapsedMs()) ?? 0);
    };
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const startTick = () => {
      if (intervalId !== null) return;
      syncElapsed();
      intervalId = setInterval(syncElapsed, 1000);
    };
    const stopTick = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      startTick();
    } else {
      syncElapsed();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopTick();
      } else {
        startTick();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      stopTick();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [frozenElapsedMs, readElapsedMs, resetKey, running, showTimer]);

  if (!showTimer) return null;
  const effectiveElapsedMs = !running && frozenElapsedMs !== null ? frozenElapsedMs : displayElapsedMs;
  return <StopwatchPill elapsedMs={effectiveElapsedMs} targetSeconds={targetSeconds} />;
}

/**
 * Round 2 paper header (56px):
 * X close button (44px, "Leave paper", or "Leave baseline" on the baseline), segmented progress strip (4px tall, 3px gaps:
 * done --accent, current --ink, rest --line), "{n}/{total}" count (interactive navigator trigger when onSelectQuestion is provided),
 * and compact Labs/Calc exam-tool toggles on the right.
 * For paged runs, displays the run status ("Question 34 · 1,218 left in Medicine") alongside the stretch bar.
 */
export function FocusHeader({
  label,
  done,
  current,
  total,
  exitHref = '/',
  onExitClick,
  mode,
  runStatus,
  showTools,
  elapsedMs,
  liveTimer,
  countdownMs,
  targetSeconds,
  navigableStart = 0,
  navigableCount,
  disabledIndices,
  segmentStates,
  draftSegments,
  onSelectQuestion,
  preview = false,
}: {
  label: string;
  done?: number;
  /** Zero-based index of the question on screen. Defaults to `done`; pass it when a revealed
   * answer already counts as done, so the number never runs ahead of the question shown. */
  current?: number;
  total?: number;
  exitHref?: string;
  onExitClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  mode?: SessionMode;
  /** Paged run status text, e.g. "Question 34 · 1,218 left in Medicine". */
  runStatus?: string;
  /** Show Labs and Calc exam-tool toggles. Defaults to true when progress is shown (active sessions). */
  showTools?: boolean;
  /** Live or frozen question elapsed time in milliseconds. Null/undefined hides the stopwatch pill. */
  elapsedMs?: number | null;
  /** Isolated live stopwatch source; when provided, FocusHeader renders LiveStopwatchPill without re-rendering parents at 1 Hz. */
  liveTimer?: FocusHeaderLiveTimer;
  /** Remaining block countdown in milliseconds for Timed Tutor runs. Null/undefined hides the countdown pill. */
  countdownMs?: number | null;
  /** Target pace per question in seconds (e.g. 63s for NEET-PG, 54s for INI-CET). */
  targetSeconds?: number;
  /** Zero-based segment index where interactive navigation begins (e.g. answeredBefore). Defaults to 0. */
  navigableStart?: number;
  /** Number of navigable questions starting at navigableStart (inclusive of furthest reached). */
  navigableCount?: number;
  /** Optional 0-based segment indices disabled from navigation (e.g. buried or suspended cards). */
  disabledIndices?: ReadonlyArray<number>;
  /** Optional explicit visual state per segment (0..total-1). */
  segmentStates?: ReadonlyArray<FocusSegmentState>;
  /** Optional boolean flags per segment indicating a kept unsaved draft on that question. */
  draftSegments?: ReadonlyArray<boolean>;
  /** Called with the 0-based segment index when the learner picks a question from the header navigator. */
  onSelectQuestion?: (index: number) => void;
  /** Preview mode for /kit: keeps ReadingControlsButton local with zero server mutations. */
  preview?: boolean;
}) {
  const segmented = done !== undefined && total !== undefined && total > 0;
  const toolsVisible = showTools ?? segmented;
  const activeIndex = segmented ? Math.min(Math.max(0, current ?? done), total - 1) : 0;
  const currentNum = segmented ? activeIndex + 1 : 0;
  const useContinuousBar = segmented && total > 25;
  const ratio = segmented ? Math.min(1, Math.max(0, done / total)) : 0;
  // Changes only when the learner flips the Timer setting, so the header still never ticks.
  const showTimer = useSyncExternalStore(subscribeReadingPrefs, readShowTimerPref, getServerShowTimer);
  const timerPill = liveTimer ? (
    <LiveStopwatchPill {...liveTimer} targetSeconds={targetSeconds} />
  ) : (
    <StopwatchPill elapsedMs={elapsedMs} targetSeconds={targetSeconds} />
  );
  const hasCountdown = typeof countdownMs === 'number' && Number.isFinite(countdownMs);
  const countdownUrgent = hasCountdown && countdownMs < 5 * 60 * 1000;
  const countdownLabel = hasCountdown ? formatCountdownClock(countdownMs) : null;
  const countdownPill = countdownLabel ? (
    <span
      className="q2-header__countdown ui-num"
      role="timer"
      aria-live="off"
      data-urgent={countdownUrgent ? 'true' : undefined}
      aria-label={`Block time remaining ${countdownLabel}${countdownUrgent ? ', low time' : ''}`}
    >
      <Clock size={13} strokeWidth={2} aria-hidden="true" focusable="false" />
      <span>{countdownLabel}</span>
    </span>
  ) : null;

  const navCount = navigableCount ?? 0;
  const interactive = segmented && total > 1 && Boolean(onSelectQuestion) && navCount > 0;
  const navEnd = navigableStart + navCount;
  const disabledSet = disabledIndices && disabledIndices.length > 0 ? new Set(disabledIndices) : null;
  const isDisabled = (i: number) => Boolean(disabledSet?.has(i));
  const isNavigable = (i: number) => interactive && i >= navigableStart && i < navEnd && !isDisabled(i);
  const getSegmentState = (i: number): FocusSegmentState =>
    segmentStates?.[i] ?? (i === activeIndex ? 'current' : i < (done ?? 0) ? 'done' : 'todo');
  const hasKeptDraft = (i: number) => Boolean(draftSegments?.[i]) && i !== activeIndex;
  const hasAnyOtherDraft = Boolean(
    segmented && draftSegments?.some((dirty, i) => dirty && i !== activeIndex),
  );

  const [navOpen, setNavOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const navPopoverId = useId();
  const navWrapRef = useRef<HTMLDivElement | null>(null);
  const navPopoverRef = useRef<HTMLDivElement | null>(null);
  const navTriggerRef = useRef<HTMLButtonElement | null>(null);

  const useSheet = useContinuousBar || isMobile;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Warm the navigator chunk once the page is idle so it still opens if the connection drops mid-session.
  useEffect(() => {
    if (!interactive) return;
    const warm = () => {
      preloadWhenOnline(loadPalette);
      preloadWhenOnline(loadNavSheet);
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, {timeout: 3000});
      return () => window.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(timer);
  }, [interactive]);

  useEffect(() => {
    if (!navOpen || useSheet) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setNavOpen(false);
        navTriggerRef.current?.focus();
      }
    }

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && navWrapRef.current && !navWrapRef.current.contains(target)) {
        setNavOpen(false);
      }
    }

    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [navOpen, useSheet]);

  useLayoutEffect(() => {
    const panel = navPopoverRef.current;
    if (!navOpen || useSheet || !panel) return;
    const place = () => {
      panel.style.translate = 'none';
      const box = panel.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const shift = box.left < 16 ? 16 - box.left : Math.min(0, width - 16 - box.right);
      panel.style.translate = `${shift}px 0`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [navOpen, useSheet]);

  function selectQuestion(targetIndex: number) {
    if (!isNavigable(targetIndex)) return;
    setNavOpen(false);
    onSelectQuestion?.(targetIndex);
  }

  function renderProgressTrack(valuetext: string) {
    if (!segmented) return null;
    if (useContinuousBar) {
      return (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          aria-valuetext={valuetext}
          className="q2-header__bar"
        >
          <span className="q2-header__bar-fill" style={{transform: `scaleX(${ratio})`}} />
        </div>
      );
    }

    const interactiveTrack = interactive && !isMobile;

    return (
      <div
        role={interactiveTrack ? 'group' : 'progressbar'}
        aria-label={interactiveTrack ? `${label}, ${valuetext}` : label}
        aria-valuemin={interactiveTrack ? undefined : 0}
        aria-valuemax={interactiveTrack ? undefined : total}
        aria-valuenow={interactiveTrack ? undefined : done}
        aria-valuetext={interactiveTrack ? undefined : valuetext}
        className="q2-header__segments"
        style={{gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`}}
      >
        {Array.from({length: total}, (_, i) => {
          const state = getSegmentState(i);
          const isCurrent = i === activeIndex;
          const showDraft = hasKeptDraft(i);
          if (interactiveTrack && isNavigable(i)) {
            const stateDesc = isCurrent ? 'current' : state === 'done' ? 'answered' : 'visited';
            return (
              <button
                key={i}
                type="button"
                className="q2-header__seg-btn"
                data-state={state}
                data-draft={showDraft ? 'true' : undefined}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`Question ${i + 1}, ${stateDesc}${showDraft ? ', unsaved draft' : ''}`}
                onClick={() => selectQuestion(i)}
              >
                <span className="q2-header__seg" data-state={state} aria-hidden="true" />
              </button>
            );
          }
          return (
            <span
              key={i}
              className="q2-header__seg"
              data-state={state}
              data-disabled={isDisabled(i) ? 'true' : undefined}
            />
          );
        })}
      </div>
    );
  }

  const paletteItems: PaletteItem[] =
    interactive && navOpen && segmented
      ? Array.from({length: total}, (_, i) => {
          const state = getSegmentState(i);
          const canJump = isNavigable(i);
          return {
            index: i,
            label: String(i + 1),
            answered: state === 'done',
            marked: false,
            visited: canJump || state === 'done',
            disabled: !canJump,
            skipped: isDisabled(i),
            hasDraft: hasKeptDraft(i),
          };
        })
      : [];

  function renderCountControl() {
    if (!segmented) return null;
    if (!interactive) {
      return (
        <span className="q2-header__count ui-num" aria-hidden="true">
          {currentNum}/{total}
        </span>
      );
    }

    const prefetchPalette = () => {
      preloadWhenOnline(loadPalette);
    };

    return (
      <div className="q2-nav" ref={navWrapRef}>
        <button
          ref={navTriggerRef}
          type="button"
          className="q2-header__count-trigger ui-num"
          aria-haspopup="dialog"
          aria-expanded={navOpen}
          aria-controls={useSheet ? undefined : navPopoverId}
          aria-label={`${currentNum}/${total}, open question navigator${hasAnyOtherDraft ? ', unsaved drafts on other cards' : ''}`}
          onPointerEnter={prefetchPalette}
          onFocus={prefetchPalette}
          onClick={() => setNavOpen((v) => !v)}
        >
          <span className="q2-header__count-pill">
            <span className="q2-header__count">
              {currentNum}/{total}
            </span>
            {hasAnyOtherDraft ? <span className="q2-nav__trigger-dot" aria-hidden="true" /> : null}
            <ChevronDown size={14} strokeWidth={2} aria-hidden="true" focusable="false" />
          </span>
        </button>

        {navOpen && !useSheet ? (
          <div
            id={navPopoverId}
            role="dialog"
            aria-label="Question navigator"
            data-question-navigator="true"
            ref={navPopoverRef}
            className="q2-nav__popover ui-popover-enter"
          >
            <div className="q2-nav__head">
              <span className="q2-nav__title">Question navigator</span>
              <span className="q2-nav__meta ui-num">
                {done} of {total} done
              </span>
            </div>
            <LazyPanelBoundary label="Question navigator">
              <Palette
                items={paletteItems}
                currentIndex={activeIndex}
                showFilters={false}
                showMarked={false}
                compact
                onSelect={(targetIndex) => selectQuestion(targetIndex)}
              />
            </LazyPanelBoundary>
          </div>
        ) : null}

        {useSheet ? (
          <LazyPanelBoundary silent>
            <Sheet
              open={navOpen}
              onClose={() => setNavOpen(false)}
              title="Question navigator"
              className="q2-nav-sheet"
              fallbackFocusSelector={NAV_SHEET_FALLBACK_FOCUS}
            >
              {navOpen ? (
                <div className="q2-nav-sheet__body">
                  <p className="q2-nav-sheet__meta ui-num">
                    {done} of {total} done
                  </p>
                  <LazyPanelBoundary label="Question navigator">
                    <Palette
                      items={paletteItems}
                      currentIndex={activeIndex}
                      showFilters={false}
                      showMarked={false}
                      onSelect={(targetIndex) => selectQuestion(targetIndex)}
                    />
                  </LazyPanelBoundary>
                </div>
              ) : null}
            </Sheet>
          </LazyPanelBoundary>
        ) : null}
      </div>
    );
  }

  const hasProgressTrack = Boolean(runStatus) || segmented;
  const hasTimerPill = liveTimer ? showTimer : clampElapsedMs(elapsedMs) !== null;
  const useTwoRowHeader = hasTimerPill && hasProgressTrack;

  return (
    <header
      className={`q2-header${runStatus ? ' q2-header--paged' : ''}${useTwoRowHeader ? ' q2-header--two-row' : ''}`}
    >
      <Link
        href={exitHref}
        onClick={onExitClick}
        className="q2-header__close"
        aria-label={mode === 'diagnostic' ? 'Leave baseline' : 'Leave paper'}
      >
        <X size={22} strokeWidth={1.7} aria-hidden="true" focusable="false" />
      </Link>
      {runStatus ? (
        <div className="q2-header__run">
          <p className="q2-header__run-status ui-num">{runStatus}</p>
          {renderProgressTrack(`${done} of ${total} in this stretch`)}
        </div>
      ) : null}
      {runStatus && segmented ? (
        <>
          {renderCountControl()}
          {countdownPill}
          {timerPill}
        </>
      ) : null}
      {!runStatus && segmented ? (
        <>
          {renderProgressTrack(`${done} of ${total} done`)}
          {renderCountControl()}
          {countdownPill}
          {timerPill}
        </>
      ) : null}
      {!segmented ? (
        <>
          {countdownPill}
          {timerPill}
        </>
      ) : null}
      <div className="q2-header__actions">
        <LazyPanelBoundary silent>
          <ReadingControlsButton preview={preview} />
        </LazyPanelBoundary>
        {toolsVisible ? (
          <LazyPanelBoundary silent>
            <ExamTools />
          </LazyPanelBoundary>
        ) : null}
      </div>
    </header>
  );
}
