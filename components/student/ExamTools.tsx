"use client";

import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { Calculator, FlaskConical, X } from "lucide-react";
import type { CalculatorState } from "../../lib/calculator";
import type { LabUnitSystem } from "../../lib/lab-values";
import {
  getExamToolKeyShortcuts,
  resolveExamToolShortcut,
} from "../../lib/exam-tools-a11y.mjs";
import { useShortcutsEnabled } from "./shortcuts-pref";

const loadLabReferencePanel = () =>
  import("./LabReferencePanel").then((mod) => mod.LabReferencePanel);

const loadBasicCalculator = () =>
  import("./BasicCalculator").then((mod) => mod.BasicCalculator);

const LabReferencePanel = dynamic(loadLabReferencePanel, { ssr: false });
const BasicCalculator = dynamic(loadBasicCalculator, { ssr: false });

function preloadLabReferencePanel() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  void loadLabReferencePanel().catch(() => {
    // Offline or transient prefetch failure; error boundary handles on-open errors.
  });
}

function preloadBasicCalculator() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  void loadBasicCalculator().catch(() => {
    // Offline or transient prefetch failure; error boundary handles on-open errors.
  });
}

type ExamToolErrorBoundaryProps = {
  toolName: string;
  variant: "labs" | "calc";
  onClose: () => void;
  onRetry: () => void;
  children: ReactNode;
};

class ExamToolErrorBoundary extends Component<
  ExamToolErrorBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private handleRetry = () => {
    this.setState({ failed: false });
    this.props.onRetry();
  };

  render() {
    if (!this.state.failed) return this.props.children;

    const { toolName, variant, onClose } = this.props;
    const offline =
      typeof navigator !== "undefined" && navigator.onLine === false;
    const message = offline
      ? `${toolName} isn’t cached for offline use yet. Reconnect once to load it.`
      : `Couldn’t load ${toolName.toLowerCase()}. Check your connection and try again.`;
    const containerClass = variant === "labs" ? "et-drawer" : "et-calc-popover";
    const dataTool = variant === "labs" ? "labs" : "calculator";

    return (
      <section
        className={containerClass}
        role="alert"
        aria-label={toolName}
        data-exam-tool={dataTool}
      >
        <div
          className={
            variant === "calc"
              ? "et-panel-head et-panel-head--compact"
              : "et-panel-head"
          }
        >
          <h2 className="et-panel-title">{toolName}</h2>
          <button
            type="button"
            className="et-panel-close"
            aria-label={`Close ${toolName.toLowerCase()}`}
            onClick={onClose}
          >
            <X
              size={18}
              strokeWidth={1.75}
              aria-hidden="true"
              focusable="false"
            />
          </button>
        </div>
        <div className="et-tool-fallback">
          <p className="et-tool-fallback__msg">{message}</p>
          <button
            type="button"
            className="et-tool-fallback__retry"
            onClick={this.handleRetry}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }
}

const DESKTOP_MEDIA_QUERY = "(min-width: 960px)";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(true);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    )
      return;
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    setIsDesktop(mq.matches);
    const onChange = (event: MediaQueryListEvent) =>
      setIsDesktop(event.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest(
      'input,select,textarea,[contenteditable=true],[contenteditable=""]',
    ),
  );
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
  // React keeps a failed lazy import failed for good, so "Try again" swaps in a fresh one.
  const [LabsPanel, setLabsPanel] = useState(() => LabReferencePanel);
  const [CalcPanel, setCalcPanel] = useState(() => BasicCalculator);
  const lastOpenedRef = useRef<"labs" | "calc">("labs");
  const labsTriggerRef = useRef<HTMLButtonElement>(null);
  const calcTriggerRef = useRef<HTMLButtonElement>(null);
  const labPrefsRef = useRef<{ query: string; units: LabUnitSystem }>({
    query: "",
    units: "conventional",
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

  const retryLabs = useCallback(() => {
    setLabsPanel(() => dynamic(loadLabReferencePanel, { ssr: false }));
  }, []);

  const retryCalc = useCallback(() => {
    setCalcPanel(() => dynamic(loadBasicCalculator, { ssr: false }));
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    const warm = () => {
      preloadLabReferencePanel();
      preloadBasicCalculator();
    };

    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 3000 });
      return () => window.cancelIdleCallback?.(id);
    }

    const timer = window.setTimeout(warm, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  const restoreFocus = useCallback((tool: "labs" | "calc") => {
    const btn =
      tool === "labs" ? labsTriggerRef.current : calcTriggerRef.current;
    btn?.focus();
    requestAnimationFrame(() => {
      if (document.activeElement !== btn) btn?.focus();
    });
  }, []);

  const closeLabs = useCallback(() => {
    setLabsOpen(false);
    restoreFocus("labs");
  }, [restoreFocus]);

  const closeCalc = useCallback(() => {
    setCalcOpen(false);
    restoreFocus("calc");
  }, [restoreFocus]);

  const toggleLabs = useCallback(() => {
    setLabsOpen((prev) => {
      const next = !prev;
      if (next) {
        lastOpenedRef.current = "labs";
        if (!isDesktop) setCalcOpen(false);
      } else {
        restoreFocus("labs");
      }
      return next;
    });
  }, [isDesktop, restoreFocus]);

  const toggleCalc = useCallback(() => {
    setCalcOpen((prev) => {
      const next = !prev;
      if (next) {
        lastOpenedRef.current = "calc";
        if (!isDesktop) setLabsOpen(false);
      } else {
        restoreFocus("calc");
      }
      return next;
    });
  }, [isDesktop, restoreFocus]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const intent = resolveExamToolShortcut(
        {
          key: event.key,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          isEditableTarget: isEditableTarget(event.target),
          focusInCalc: Boolean(
            active?.closest('[data-exam-tool="calculator"]'),
          ),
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
        case "close_calc":
          closeCalc();
          break;
        case "close_labs":
          closeLabs();
          break;
        case "toggle_labs":
          toggleLabs();
          break;
        case "toggle_calc":
          toggleCalc();
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    calcOpen,
    closeCalc,
    closeLabs,
    labsOpen,
    shortcutsEnabled,
    toggleCalc,
    toggleLabs,
  ]);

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
          <FlaskConical
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            focusable="false"
          />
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
          <Calculator
            size={16}
            strokeWidth={1.75}
            aria-hidden="true"
            focusable="false"
          />
          <span>Calc</span>
        </button>
      </div>

      {labsOpen ? (
        <ExamToolErrorBoundary
          toolName="Lab values"
          variant="labs"
          onClose={closeLabs}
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
      ) : null}

      {calcOpen ? (
        <ExamToolErrorBoundary
          toolName="Calculator"
          variant="calc"
          onClose={closeCalc}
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
      ) : null}
    </>
  );
}
