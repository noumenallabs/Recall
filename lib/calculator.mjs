/**
 * Pure four-function exam calculator state machine.
 * Supports: +, -, *, /, %, √, ±, decimal, backspace, C (clear entry), AC (all clear),
 * and memory keys (MC, MR, M+, M-).
 */

/**
 * @typedef {'+' | '-' | '*' | '/'} CalcOperator
 *
 * @typedef {{
 *   display: string;
 *   accumulator: number | null;
 *   operator: CalcOperator | null;
 *   waitingForOperand: boolean;
 *   operandReady?: boolean;
 *   memory: number;
 *   error: boolean;
 * }} CalculatorState
 *
 * `waitingForOperand` means the next digit starts a new entry. `operandReady` means the shown value
 * (from √, %, ±, MR, M+ or M-) already is the second operand, so an operator key must evaluate it.
 */

const MAX_DIGITS = 12;

/** @returns {CalculatorState} */
export function createCalculatorState() {
  return {
    display: "0",
    accumulator: null,
    operator: null,
    waitingForOperand: false,
    memory: 0,
    error: false,
  };
}

/**
 * Formats a finite number cleanly for display, removing floating-point noise like 0.30000000000000004.
 * @param {number} value
 * @returns {string}
 */
export function formatCalculatorNumber(value) {
  if (!Number.isFinite(value)) return "Error";
  const normalized = Object.is(value, -0) ? 0 : value;
  const rounded = Number(normalized.toPrecision(12));
  const str = String(rounded);
  if (str.length <= MAX_DIGITS + 2) return str;
  return rounded.toExponential(6);
}

/**
 * @param {number} a
 * @param {number} b
 * @param {CalcOperator} op
 * @returns {number | null}
 */
function compute(a, b, op) {
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return b === 0 ? null : a / b;
    default:
      return b;
  }
}

/**
 * @param {CalculatorState} state
 * @param {string} digit - '0'..'9'
 * @returns {CalculatorState}
 */
export function inputDigit(state, digit) {
  if (!/^[0-9]$/.test(digit)) return state;
  if (state.error) {
    return {
      ...createCalculatorState(),
      memory: state.memory,
      display: digit,
    };
  }
  if (state.waitingForOperand) {
    return {
      ...state,
      display: digit,
      waitingForOperand: false,
      operandReady: false,
    };
  }
  const digitCount = state.display.replace(/[^0-9]/g, "").length;
  if (digitCount >= MAX_DIGITS) return state;
  return {
    ...state,
    display: state.display === "0" ? digit : state.display + digit,
  };
}

/**
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function inputDecimal(state) {
  if (state.error) {
    return {
      ...createCalculatorState(),
      memory: state.memory,
      display: "0.",
    };
  }
  if (state.waitingForOperand) {
    return {
      ...state,
      display: "0.",
      waitingForOperand: false,
      operandReady: false,
    };
  }
  if (state.display.includes(".")) return state;
  return {
    ...state,
    display: state.display + ".",
  };
}

/**
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function inputBackspace(state) {
  if (state.error) {
    return { ...createCalculatorState(), memory: state.memory };
  }
  if (state.waitingForOperand) return state;
  if (
    state.display.length <= 1 ||
    (state.display.length === 2 && state.display.startsWith("-"))
  ) {
    return { ...state, display: "0" };
  }
  return { ...state, display: state.display.slice(0, -1) };
}

/**
 * Clears the current entry only (preserves pending operation and memory).
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function clearEntry(state) {
  if (state.error) {
    return { ...createCalculatorState(), memory: state.memory };
  }
  return {
    ...state,
    display: "0",
    waitingForOperand: false,
    operandReady: false,
  };
}

/**
 * All-Clear: resets display, accumulator, operator, and error (preserves memory, use MC to clear memory).
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function allClear(state) {
  return {
    ...createCalculatorState(),
    memory: state.memory,
  };
}

/**
 * @param {CalculatorState} state
 * @param {CalcOperator} nextOperator
 * @returns {CalculatorState}
 */
export function inputOperator(state, nextOperator) {
  if (state.error) return state;
  const inputValue = Number(state.display);
  if (!Number.isFinite(inputValue)) {
    return { ...state, display: "Error", error: true };
  }

  if (state.operator && state.waitingForOperand && !state.operandReady) {
    return { ...state, operator: nextOperator };
  }

  if (state.accumulator === null) {
    return {
      ...state,
      accumulator: inputValue,
      operator: nextOperator,
      waitingForOperand: true,
      operandReady: false,
    };
  }

  const result = compute(
    state.accumulator,
    inputValue,
    state.operator ?? nextOperator,
  );
  if (result === null || !Number.isFinite(result)) {
    return {
      ...createCalculatorState(),
      memory: state.memory,
      display: "Error",
      error: true,
    };
  }

  return {
    ...state,
    display: formatCalculatorNumber(result),
    accumulator: result,
    operator: nextOperator,
    waitingForOperand: true,
    operandReady: false,
  };
}

/**
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function evaluateEquals(state) {
  if (state.error || state.operator === null || state.accumulator === null) {
    return state;
  }
  const inputValue = Number(state.display);
  if (!Number.isFinite(inputValue)) {
    return { ...state, display: "Error", error: true };
  }
  const result = compute(state.accumulator, inputValue, state.operator);
  if (result === null || !Number.isFinite(result)) {
    return {
      ...createCalculatorState(),
      memory: state.memory,
      display: "Error",
      error: true,
    };
  }
  return {
    ...state,
    display: formatCalculatorNumber(result),
    accumulator: null,
    operator: null,
    waitingForOperand: true,
    operandReady: false,
  };
}

/**
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function toggleSign(state) {
  if (state.error) return state;
  const value = Number(state.display);
  if (!Number.isFinite(value) || value === 0) return state;
  return {
    ...state,
    display: formatCalculatorNumber(-value),
    operandReady: state.waitingForOperand,
  };
}

/**
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function applyPercent(state) {
  if (state.error) return state;
  const value = Number(state.display);
  if (!Number.isFinite(value)) return state;
  const next =
    state.accumulator !== null &&
    (state.operator === "+" || state.operator === "-")
      ? (state.accumulator * value) / 100
      : value / 100;
  return {
    ...state,
    display: formatCalculatorNumber(next),
    waitingForOperand: true,
    operandReady: true,
  };
}

/**
 * @param {CalculatorState} state
 * @returns {CalculatorState}
 */
export function applySqrt(state) {
  if (state.error) return state;
  const value = Number(state.display);
  if (!Number.isFinite(value) || value < 0) {
    return {
      ...createCalculatorState(),
      memory: state.memory,
      display: "Error",
      error: true,
    };
  }
  return {
    ...state,
    display: formatCalculatorNumber(Math.sqrt(value)),
    waitingForOperand: true,
    operandReady: true,
  };
}

/**
 * Memory operations: MC, MR, M+, M-.
 * @param {CalculatorState} state
 * @param {'MC' | 'MR' | 'M+' | 'M-'} action
 * @returns {CalculatorState}
 */
export function applyMemory(state, action) {
  if (action === "MC") {
    return { ...state, memory: 0 };
  }
  if (action === "MR") {
    return {
      ...state,
      display: formatCalculatorNumber(state.memory),
      waitingForOperand: true,
      operandReady: true,
      error: false,
    };
  }
  if (state.error) return state;
  const value = Number(state.display);
  if (!Number.isFinite(value)) return state;
  const delta = action === "M+" ? value : -value;
  return {
    ...state,
    memory: Number((state.memory + delta).toPrecision(12)),
    waitingForOperand: true,
    operandReady: true,
  };
}
