'use client';

import {useCallback, useEffect, useRef, useState, type KeyboardEvent} from 'react';
import {X} from 'lucide-react';
import {Sheet} from '../ui/Sheet';
import {
  allClear,
  applyMemory,
  applyPercent,
  applySqrt,
  clearEntry,
  createCalculatorState,
  evaluateEquals,
  inputBackspace,
  inputDecimal,
  inputDigit,
  inputOperator,
  toggleSign,
  type CalculatorState,
} from '../../lib/calculator';

export type BasicCalculatorProps = {
  open: boolean;
  isDesktop: boolean;
  onClose: () => void;
  initialState?: CalculatorState | null;
  onStateChange?: (state: CalculatorState) => void;
};

export function BasicCalculator({
  open,
  isDesktop,
  onClose,
  initialState = null,
  onStateChange,
}: BasicCalculatorProps) {
  const [state, setState] = useState<CalculatorState>(() => initialState ?? createCalculatorState());
  const containerRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  const onStateChangeRef = useRef(onStateChange);

  stateRef.current = state;
  onStateChangeRef.current = onStateChange;

  useEffect(() => {
    onStateChangeRef.current?.(state);
  }, [state]);

  useEffect(() => {
    return () => {
      onStateChangeRef.current?.(stateRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      containerRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, isDesktop]);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const {key, shiftKey} = event;

      if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }

      // Let Shift+L / Shift+C bubble to the global ExamTools toggle handler.
      if (shiftKey && (key.toLowerCase() === 'c' || key.toLowerCase() === 'l')) {
        return;
      }

      if (/^[0-9]$/.test(key)) {
        event.preventDefault();
        event.stopPropagation();
        setState((prev) => inputDigit(prev, key));
        return;
      }

      if (key === '.') {
        event.preventDefault();
        event.stopPropagation();
        setState((prev) => inputDecimal(prev));
        return;
      }

      if (key === '+' || key === '-' || key === '*' || key === '/') {
        event.preventDefault();
        event.stopPropagation();
        setState((prev) => inputOperator(prev, key));
        return;
      }

      if (key === '%') {
        event.preventDefault();
        event.stopPropagation();
        setState((prev) => applyPercent(prev));
        return;
      }

      if (key === 'Enter' || key === '=') {
        event.preventDefault();
        event.stopPropagation();
        setState((prev) => evaluateEquals(prev));
        return;
      }

      if (key === 'Backspace') {
        event.preventDefault();
        event.stopPropagation();
        setState((prev) => inputBackspace(prev));
        return;
      }

      if (key === 'Delete' || (!shiftKey && key.toLowerCase() === 'c')) {
        event.preventDefault();
        event.stopPropagation();
        setState((prev) => clearEntry(prev));
      }
    },
    [onClose],
  );

  if (!open) return null;

  const hasMemory = state.memory !== 0;

  const content = (
    <div
      ref={containerRef}
      className="et-calc-body"
      data-exam-tool="calculator"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
    >
      <div className="et-calc-display-wrap">
        <div
          className="et-calc-display ui-num"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-testid="calc-display"
        >
          {hasMemory ? (
            <span className="et-calc-mem-badge" aria-label="Memory stored">
              M
            </span>
          ) : null}
          <span className="et-calc-value">{state.display}</span>
        </div>
      </div>

      <div className="et-calc-grid" role="group" aria-label="Calculator keypad">
        {/* Row 1: Memory */}
        <button
          type="button"
          className="et-calc-key et-calc-key--mem"
          aria-label="Memory clear"
          onClick={() => setState((prev) => applyMemory(prev, 'MC'))}
        >
          MC
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--mem"
          aria-label="Memory recall"
          onClick={() => setState((prev) => applyMemory(prev, 'MR'))}
        >
          MR
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--mem"
          aria-label="Memory add"
          onClick={() => setState((prev) => applyMemory(prev, 'M+'))}
        >
          M+
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--mem"
          aria-label="Memory subtract"
          onClick={() => setState((prev) => applyMemory(prev, 'M-'))}
        >
          M−
        </button>

        {/* Row 2: Clear & unary */}
        <button
          type="button"
          className="et-calc-key et-calc-key--fn"
          aria-label="All clear"
          onClick={() => setState((prev) => allClear(prev))}
        >
          AC
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--fn"
          aria-label="Clear entry"
          onClick={() => setState((prev) => clearEntry(prev))}
        >
          C
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--fn"
          aria-label="Square root"
          onClick={() => setState((prev) => applySqrt(prev))}
        >
          √
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--fn"
          aria-label="Percent"
          onClick={() => setState((prev) => applyPercent(prev))}
        >
          %
        </button>

        {/* Row 3: 7 8 9 ÷ */}
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '7'))}
        >
          7
        </button>
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '8'))}
        >
          8
        </button>
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '9'))}
        >
          9
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--op"
          aria-label="Divide"
          aria-pressed={state.operator === '/' && state.waitingForOperand}
          onClick={() => setState((prev) => inputOperator(prev, '/'))}
        >
          ÷
        </button>

        {/* Row 4: 4 5 6 × */}
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '4'))}
        >
          4
        </button>
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '5'))}
        >
          5
        </button>
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '6'))}
        >
          6
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--op"
          aria-label="Multiply"
          aria-pressed={state.operator === '*' && state.waitingForOperand}
          onClick={() => setState((prev) => inputOperator(prev, '*'))}
        >
          ×
        </button>

        {/* Row 5: 1 2 3 − */}
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '1'))}
        >
          1
        </button>
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '2'))}
        >
          2
        </button>
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '3'))}
        >
          3
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--op"
          aria-label="Subtract"
          aria-pressed={state.operator === '-' && state.waitingForOperand}
          onClick={() => setState((prev) => inputOperator(prev, '-'))}
        >
          −
        </button>

        {/* Row 6: ± 0 . + */}
        <button
          type="button"
          className="et-calc-key et-calc-key--fn"
          aria-label="Toggle sign"
          onClick={() => setState((prev) => toggleSign(prev))}
        >
          ±
        </button>
        <button
          type="button"
          className="et-calc-key ui-num"
          onClick={() => setState((prev) => inputDigit(prev, '0'))}
        >
          0
        </button>
        <button
          type="button"
          className="et-calc-key"
          aria-label="Decimal point"
          onClick={() => setState((prev) => inputDecimal(prev))}
        >
          .
        </button>
        <button
          type="button"
          className="et-calc-key et-calc-key--op"
          aria-label="Add"
          aria-pressed={state.operator === '+' && state.waitingForOperand}
          onClick={() => setState((prev) => inputOperator(prev, '+'))}
        >
          +
        </button>

        {/* Row 7: Equals */}
        <button
          type="button"
          className="et-calc-key et-calc-key--eq"
          aria-label="Equals"
          onClick={() => setState((prev) => evaluateEquals(prev))}
        >
          =
        </button>
      </div>
    </div>
  );

  if (!isDesktop) {
    return (
      <Sheet open={open} onClose={onClose} title="Calculator" className="et-sheet et-sheet--calc">
        {content}
      </Sheet>
    );
  }

  return (
    <section
      className="et-calc-popover"
      role="region"
      aria-label="Calculator"
      data-exam-tool="calculator"
    >
      <div className="et-panel-head et-panel-head--compact">
        <h2 className="et-panel-title">Calculator</h2>
        <button
          type="button"
          className="et-panel-close"
          aria-label="Close calculator"
          onClick={onClose}
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" focusable="false" />
        </button>
      </div>
      {content}
    </section>
  );
}
