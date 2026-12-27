export type CalcOperator = "+" | "-" | "*" | "/";

export type CalculatorState = {
  display: string;
  accumulator: number | null;
  operator: CalcOperator | null;
  waitingForOperand: boolean;
  /** The shown value (from √, %, ±, MR, M+ or M-) already is the second operand. */
  operandReady?: boolean;
  memory: number;
  error: boolean;
};

export declare function createCalculatorState(): CalculatorState;
export declare function formatCalculatorNumber(value: number): string;
export declare function inputDigit(
  state: CalculatorState,
  digit: string,
): CalculatorState;
export declare function inputDecimal(state: CalculatorState): CalculatorState;
export declare function inputBackspace(state: CalculatorState): CalculatorState;
export declare function clearEntry(state: CalculatorState): CalculatorState;
export declare function allClear(state: CalculatorState): CalculatorState;
export declare function inputOperator(
  state: CalculatorState,
  nextOperator: CalcOperator,
): CalculatorState;
export declare function evaluateEquals(state: CalculatorState): CalculatorState;
export declare function toggleSign(state: CalculatorState): CalculatorState;
export declare function applyPercent(state: CalculatorState): CalculatorState;
export declare function applySqrt(state: CalculatorState): CalculatorState;
export declare function applyMemory(
  state: CalculatorState,
  action: "MC" | "MR" | "M+" | "M-",
): CalculatorState;
