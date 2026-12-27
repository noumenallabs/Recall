import type { MockAnswerInput } from "./traps";

export type MockFlushResult = { ok: true } | { ok: false; message: string };

export interface MockAnswerFlusher {
  markDirty(answer: MockAnswerInput): void;
  flushNow(): Promise<MockFlushResult>;
  drain(): Promise<MockFlushResult>;
  dispose(): void;
  dirtySize(): number;
  hasInFlight(): boolean;
}

export function createMockAnswerFlusher(options: {
  saveBatch: (
    answers: MockAnswerInput[],
  ) => Promise<{ ok: boolean; message?: string }>;
  debounceMs?: number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}): MockAnswerFlusher;
