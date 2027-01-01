'use client';

import {Component, createRef, useCallback, useEffect, useRef, useState, type ReactNode} from 'react';
import dynamic from 'next/dynamic';
import {Calculator, FlaskConical, X} from 'lucide-react';
import type {CalculatorState} from '../../lib/calculator';
import type {LabUnitSystem} from '../../lib/lab-values';
import {getExamToolKeyShortcuts, resolveExamToolShortcut} from '../../lib/exam-tools-a11y.mjs';
import {SegmentedTabs} from '../ui/SegmentedTabs';
import {Sheet} from '../ui/Sheet';
import {Skeleton} from '../ui/Skeleton';
import {
  hasOpenNonToolModal,
  isEditableTarget,
  isHighlightModeActive,
} from './shortcut-guards';
import {isReadingPopoverFocused} from '../../lib/reading-prefs';
import {useShortcutsEnabled} from './shortcuts-pref';

let labReferencePanelLoaded = false;
let basicCalculatorLoaded = false;

const loadLabReferencePanel = () =>
  import('./LabReferencePanel').then((mod) => {
    labReferencePanelLoaded = true;
    return mod.LabReferencePanel;
  });

const loadBasicCalculator = () =>
  import('./BasicCalculator').then((mod) => {
    basicCalculatorLoaded = true;
    return mod.BasicCalculator;
  });

const LAB_SKELETON_GROUPS = [
  {
    titleWidth: 112,
    rows: [
      {nameWidth: '52%', valueWidth: 74},
      {nameWidth: '62%', valueWidth: 62},
      {nameWidth: '46%', valueWidth: 84},
      {nameWidth: '56%', valueWidth: 70},
    ],
  },
  {
    titleWidth: 128,
    rows: [
      {nameWidth: '58%', valueWidth: 64},
      {nameWidth: '42%', valueWidth: 82},
      {nameWidth: '64%', valueWidth: 72},
      {nameWidth: '50%', valueWidth: 60},
    ],
  },
] as const;

function LabsPanelSkeleton() {
  return (
    <div
      className="et-labs-skeleton"
      role="status"
      aria-label="Loading lab values"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="et-labs-skeleton__controls" aria-hidden="true">
        <Skeleton width="100%" height={44} />
        <div className="et-skeleton-segmented">
          <Skeleton width="100%" height={28} radius="pill" />
          <Skeleton width="100%" height={28} radius="pill" />
        </div>
      </div>

      <div className="et-labs-skeleton__list" aria-hidden="true">
        {LAB_SKELETON_GROUPS.map((group, groupIdx) => (
          <div key={groupIdx} className="et-lab-group">
            <Skeleton width={group.titleWidth} height={12} />
            <div className="et-lab-rows">
              {group.rows.map((row, rowIdx) => (
                <div key={rowIdx} className="et-lab-row et-lab-row--skeleton">
                  <Skeleton width={row.nameWidth} height={14} />
                  <Skeleton width={row.valueWidth} height={14} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const CALC_SKELETON_KEYS = Array.from({length: 24}, (_, idx) => idx);

function CalculatorPanelSkeleton() {
  return (
    <div
      className="et-calc-skeleton"
      role="status"
      aria-label="Loading calculator"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="et-calc-display-wrap" aria-hidden="true">
        <Skeleton width="100%" height={48} />
      </div>

      <div className="et-calc-grid" aria-hidden="true">
        {CALC_SKELETON_KEYS.map((keyIdx) => (
          <Skeleton key={keyIdx} width="100%" height={44} />
        ))}
        <Skeleton width="100%" height={44} className="et-calc-key--eq-skeleton" />
      </div>
    </div>
  );
}

const LabReferencePanel = dynamic(loadLabReferencePanel, {
  ssr: false,
  loading: () => <LabsPanelSkeleton />,
});

const BasicCalculator = dynamic(loadBasicCalculator, {
  ssr: false,
  loading: () => <CalculatorPanelSkeleton />,
});

function createLabsPanelDynamic() {
  return dynamic(loadLabReferencePanel, {
    ssr: false,
    loading: () => <LabsPanelSkeleton />,
  });
}

function createBasicCalculatorDynamic() {
  return dynamic(loadBasicCalculator, {
    ssr: false,
    loading: () => <CalculatorPanelSkeleton />,
  });
}

function preloadLabReferencePanel() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  void loadLabReferencePanel().catch(() => {
    // Offline or transient prefetch failure; error boundary handles on-open errors.
  });
}

function preloadBasicCalculator() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  void loadBasicCalculator().catch(() => {
    // Offline or transient prefetch failure; error boundary handles on-open errors.
  });
}

type ExamToolVariant = 'labs' | 'calc';

const DRAWER_PANEL_ID = 'et-drawer-panel';
const DRAWER_TAB_IDS: Record<ExamToolVariant, string> = {
  labs: 'et-drawer-tab-labs',
  calc: 'et-drawer-tab-calc',
};

type ExamToolShellProps = {
  open: boolean;
  isDesktop: boolean;
  variant: ExamToolVariant;
  title: string;
  onClose: () => void;
  onSelectTool: (tool: ExamToolVariant) => void;
  children: ReactNode;
};

function ExamToolShell({
  open,
  isDesktop,
  variant,
  title,
  onClose,
  onSelectTool,
  children,
}: ExamToolShellProps) {
  if (!open) return null;

  const dataTool = variant === 'labs' ? 'labs' : 'calculator';

  if (!isDesktop) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        title={title}
        className={variant === 'calc' ? 'et-sheet et-sheet--calc' : 'et-sheet'}
        dataExamTool={dataTool}
      >
        {children}
      </Sheet>
    );
  }

  const drawerItems = [
    {
      id: 'labs' as const,
      label: 'Lab values',
      tabId: DRAWER_TAB_IDS.labs,
      controls: variant === 'labs' ? DRAWER_PANEL_ID : undefined,
    },
    {
      id: 'calc' as const,
      label: 'Calculator',
      tabId: DRAWER_TAB_IDS.calc,
      controls: variant === 'calc' ? DRAWER_PANEL_ID : undefined,
    },
  ];

  return (
    <aside
      className="et-drawer"
      role="region"
      aria-label={title}
      data-exam-tool={dataTool}
    >
      <div className="et-panel-head">
        <SegmentedTabs
          mode="tablist"
          size="compact"
          label="Exam tools"
          value={variant}
          onChange={onSelectTool}
          items={drawerItems}
        />
        <button
          type="button"
          className="et-panel-close"
          aria-label={`Close ${title.toLowerCase()}`}
          onClick={onClose}
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" focusable="false" />
        </button>
      </div>
      <div
        id={DRAWER_PANEL_ID}
        role="tabpanel"
        aria-labelledby={DRAWER_TAB_IDS[variant]}
        className="et-drawer-panel"
      >
        {children}
      </div>
    </aside>
  );
}

type ExamToolErrorBoundaryProps = {
  toolName: string;
  onError?: () => void;
  onRetry: () => void;
  children: ReactNode;
};

class ExamToolErrorBoundary extends Component<ExamToolErrorBoundaryProps, {failed: boolean}> {
  state = {failed: false};
  private retryButtonRef = createRef<HTMLButtonElement>();
  private focusFrameId: number | null = null;

  static getDerivedStateFromError() {
    return {failed: true};
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  componentDidMount() {
    if (this.state.failed) {
      this.focusRetryButton();
    }
  }

  componentDidUpdate(_prevProps: ExamToolErrorBoundaryProps, prevState: {failed: boolean}) {
    if (!prevState.failed && this.state.failed) {
      this.focusRetryButton();
    }
  }

  componentWillUnmount() {
    if (this.focusFrameId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.focusFrameId);
      this.focusFrameId = null;
    }
  }

  private focusRetryButton() {
    if (typeof requestAnimationFrame !== 'function') {
      this.retryButtonRef.current?.focus();
      return;
    }
    if (this.focusFrameId !== null) {
      cancelAnimationFrame(this.focusFrameId);
    }
    this.focusFrameId = requestAnimationFrame(() => {
      this.focusFrameId = null;
      this.retryButtonRef.current?.focus();
    });
  }

  private handleRetry = () => {
    this.setState({failed: false});
    this.props.onRetry();
  };

  render() {
    if (!this.state.failed) return this.props.children;

    const {toolName} = this.props;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const message = offline
      ? `${toolName} isn’t cached for offline use yet. Reconnect once to load it.`
      : `Couldn’t load ${toolName.toLowerCase()}. Check your connection and try again.`;

    return (
      <div className="et-tool-fallback" role="alert">
        <p className="et-tool-fallback__msg">{message}</p>
        <button
          ref={this.retryButtonRef}
          type="button"
          className="et-tool-fallback__retry"
          onClick={this.handleRetry}
        >
          Try again
        </button>
      </div>
    );
  }
}

const DESKTOP_MEDIA_QUERY = '(min-width: 960px)';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    setIsDesktop(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

/**
 * Compact Labs and Calc toggle buttons + responsive LabReferencePanel and BasicCalculator.
 * Shared across FocusHeader (StudyFlow, QuizFlow, HuntFlow) and ServerMockFlow.
 */
export function ExamTools() {
  const isDesktop = useIsDesktop();
  const [shortcutsEnabled] = useShortcutsEnabled();
  const keyShortcuts = getExamToolKeyShortcuts(shortcutsEnabled);
  const [labsOpen, setLabsOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  // React keeps a failed lazy import failed for good, so retries and reopen resets swap in a fresh one.
  const [LabsPanel, setLabsPanel] = useState(() => LabReferencePanel);
  const [CalcPanel, setCalcPanel] = useState(() => BasicCalculator);
  const labsFailedRef = useRef(false);
  const calcFailedRef = useRef(false);
  const labsOpenRef = useRef(labsOpen);
  const calcOpenRef = useRef(calcOpen);
  labsOpenRef.current = labsOpen;
  calcOpenRef.current = calcOpen;
  const lastOpenedRef = useRef<'labs' | 'calc'>('labs');
  const labsTriggerRef = useRef<HTMLButtonElement>(null);
  const calcTriggerRef = useRef<HTMLButtonElement>(null);
  const labPrefsRef = useRef<{query: string; units: LabUnitSystem}>({
    query: '',
    units: 'conventional',
  });
  const calcStateRef = useRef<CalculatorState | null>(null);

  const handleLabQueryChange = useCallback((query: string) => {
    labPrefsRef.current.query = query;
  }, []);

  const handleLabUnitsChange = useCallback((units: LabUnitSystem) => {
    labPrefsRef.current.units = units;
  }, []);

  const handleCalcStateChange = useCallback((state: CalculatorState) => {
    calcStateRef.current = state;
  }, []);

  const handleLabsError = useCallback(() => {
    labsFailedRef.current = true;
  }, []);

  const handleCalcError = useCallback(() => {
    calcFailedRef.current = true;
  }, []);

  const retryLabs = useCallback(() => {
    labsFailedRef.current = false;
    setLabsPanel(() => createLabsPanelDynamic());
  }, []);

  const retryCalc = useCallback(() => {
    calcFailedRef.current = false;
    setCalcPanel(() => createBasicCalculatorDynamic());
  }, []);

  useEffect(() => {
    if (!labsOpen && labsFailedRef.current) {
      retryLabs();
    }
  }, [labsOpen, retryLabs]);

  useEffect(() => {
    if (!calcOpen && calcFailedRef.current) {
      retryCalc();
    }
  }, [calcOpen, retryCalc]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      if (!labsOpenRef.current && (labsFailedRef.current || !labReferencePanelLoaded)) {
        retryLabs();
      }
      if (!calcOpenRef.current && (calcFailedRef.current || !basicCalculatorLoaded)) {
        retryCalc();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [retryCalc, retryLabs]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const warm = () => {
      preloadLabReferencePanel();
      preloadBasicCalculator();
    };

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, {timeout: 3000});
      return () => window.cancelIdleCallback?.(id);
    }

    const timer = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const restoreFocus = useCallback((tool: 'labs' | 'calc') => {
    const btn = tool === 'labs' ? labsTriggerRef.current : calcTriggerRef.current;
    btn?.focus();
    requestAnimationFrame(() => {
      if (document.activeElement !== btn) btn?.focus();
    });
  }, []);

  const closeLabs = useCallback(() => {
    setLabsOpen(false);
    restoreFocus('labs');
  }, [restoreFocus]);

  const closeCalc = useCallback(() => {
    setCalcOpen(false);
    restoreFocus('calc');
  }, [restoreFocus]);

  const selectTool = useCallback((tool: ExamToolVariant) => {
    lastOpenedRef.current = tool;
    if (tool === 'labs') {
      setCalcOpen(false);
      setLabsOpen(true);
    } else {
      setLabsOpen(false);
      setCalcOpen(true);
    }
  }, []);

  const toggleLabs = useCallback(() => {
    if (labsOpenRef.current) {
      closeLabs();
    } else {
      selectTool('labs');
    }
  }, [closeLabs, selectTool]);

  const toggleCalc = useCallback(() => {
    if (calcOpenRef.current) {
      closeCalc();
    } else {
      selectTool('calc');
    }
  }, [closeCalc, selectTool]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const intent = resolveExamToolShortcut(
        {
          key: event.key,
          defaultPrevented: event.defaultPrevented,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          isEditableTarget: isEditableTarget(event.target),
          isModalOpen: hasOpenNonToolModal(),
          isReadingPopoverOpen: isReadingPopoverFocused(event.target),
          isHighlightMode: isHighlightModeActive(),
          focusInCalc: Boolean(active?.closest('[data-exam-tool="calculator"]')),
          focusInLabs: Boolean(active?.closest('[data-exam-tool="labs"]')),
        },
        {
          labsOpen,
          calcOpen,
          lastOpened: lastOpenedRef.current,
          shortcutsEnabled,
        },
      );

      if (!intent) return;
      event.preventDefault();

      switch (intent.type) {
        case 'close_calc':
          closeCalc();
          break;
        case 'close_labs':
          closeLabs();
          break;
        case 'toggle_labs':
          toggleLabs();
          break;
        case 'toggle_calc':
          toggleCalc();
          break;
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [calcOpen, closeCalc, closeLabs, labsOpen, shortcutsEnabled, toggleCalc, toggleLabs]);

  return (
    <>
      <div className="et-triggers" role="group" aria-label="Exam tools">
        <button
          ref={labsTriggerRef}
          type="button"
          className="et-trigger"
          aria-pressed={labsOpen}
          aria-keyshortcuts={keyShortcuts.labs}
          onClick={toggleLabs}
          onMouseEnter={preloadLabReferencePanel}
          onFocus={preloadLabReferencePanel}
        >
          <FlaskConical size={16} strokeWidth={1.75} aria-hidden="true" focusable="false" />
          <span>Labs</span>
        </button>
        <button
          ref={calcTriggerRef}
          type="button"
          className="et-trigger"
          aria-pressed={calcOpen}
          aria-keyshortcuts={keyShortcuts.calc}
          onClick={toggleCalc}
          onMouseEnter={preloadBasicCalculator}
          onFocus={preloadBasicCalculator}
        >
          <Calculator size={16} strokeWidth={1.75} aria-hidden="true" focusable="false" />
          <span>Calc</span>
        </button>
      </div>

      {labsOpen ? (
        <ExamToolShell
          open={labsOpen}
          isDesktop={isDesktop}
          variant="labs"
          title="Lab values"
          onClose={closeLabs}
          onSelectTool={selectTool}
        >
          <ExamToolErrorBoundary
            key="labs"
            toolName="Lab values"
            onError={handleLabsError}
            onRetry={retryLabs}
          >
            <LabsPanel
              open={labsOpen}
              isDesktop={isDesktop}
              onClose={closeLabs}
              initialQuery={labPrefsRef.current.query}
              initialUnits={labPrefsRef.current.units}
              onQueryChange={handleLabQueryChange}
              onUnitsChange={handleLabUnitsChange}
            />
          </ExamToolErrorBoundary>
        </ExamToolShell>
      ) : calcOpen ? (
        <ExamToolShell
          open={calcOpen}
          isDesktop={isDesktop}
          variant="calc"
          title="Calculator"
          onClose={closeCalc}
          onSelectTool={selectTool}
        >
          <ExamToolErrorBoundary
            key="calc"
            toolName="Calculator"
            onError={handleCalcError}
            onRetry={retryCalc}
          >
            <CalcPanel
              open={calcOpen}
              isDesktop={isDesktop}
              onClose={closeCalc}
              initialState={calcStateRef.current}
              onStateChange={handleCalcStateChange}
            />
          </ExamToolErrorBoundary>
        </ExamToolShell>
      ) : null}
    </>
  );
}
