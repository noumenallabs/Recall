import type {MockAnswerInput, ServerMockItem, ServerMockSection} from './traps';

export type MockFlushResult = {ok: true} | {ok: false; message: string; sessionExpired?: boolean};

export type MockSyncStatus = 'synced' | 'saving' | 'unsaved' | 'session_expired';

export interface MockSyncState {
  status: MockSyncStatus;
  pendingCount: number;
  lastError: string | null;
}

export interface MockAnswerFlusher {
  markDirty(answer: MockAnswerInput): void;
  flushNow(): Promise<MockFlushResult>;
  drain(): Promise<MockFlushResult>;
  dispose(): void;
  clearBackup(): void;
  getState(): MockSyncState;
  dirtySize(): number;
  hasInFlight(): boolean;
}

export function isMockDeadlineError(message?: string): boolean;

export function mockDraftStorageKey(sessionId: string, profileScope?: string | null): string;

export function readMockDraftBackup(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  sessionId: string,
  profileScope?: string | null,
): MockAnswerInput[];

export function clearMockDraftBackup(
  storage: Pick<Storage, 'removeItem'> | null | undefined,
  sessionId: string,
  profileScope?: string | null,
): void;

export function mergeMockDraftIntoItems(
  items: ServerMockItem[],
  backupAnswers: MockAnswerInput[],
  activeSection?: Pick<ServerMockSection, 'startIndex' | 'endIndex'> | null,
): {items: ServerMockItem[]; applied: MockAnswerInput[]};

export function createMockAnswerFlusher(options: {
  saveBatch: (answers: MockAnswerInput[]) => Promise<{ok: boolean; message?: string; sessionExpired?: boolean}>;
  debounceMs?: number;
  retryBaseMs?: number;
  maxRetryMs?: number;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  sessionId?: string | null;
  profileScope?: string | null;
  storageKey?: string | null;
  onStateChange?: (state: MockSyncState) => void;
  isDeadlineError?: (message?: string) => boolean;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}): MockAnswerFlusher;
