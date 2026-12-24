export const OFFLINE_QUEUE_KEY: string;
export const OFFLINE_QUEUE_TTL_MS: number;
export const MAX_QUEUE_ITEMS: number;

export interface OfflineAction {
  idempotencyKey: string;
  queuedAt?: number;
  type?: string;
  payload?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type FlushSenderOutcome =
  | boolean
  | {
      ok: boolean;
      versionChanged?: boolean;
      sessionExpired?: boolean;
      transportError?: boolean;
      stop?: boolean;
      error?: string;
    };

export type FlushBatchSenderOutcome =
  | FlushSenderOutcome[]
  | {
      ok?: boolean;
      results?: FlushSenderOutcome[];
      sessionExpired?: boolean;
      transportError?: boolean;
      stop?: boolean;
      error?: string;
    };

export interface FlushResult {
  sent: number;
  failed: number;
  remaining: number;
  versionChanged: OfflineAction[];
  sessionExpired?: boolean;
}

export function queueStorageKey(scopeKey?: string | null): string;
export function readOfflineQueue(storage?: StorageLike | null, scopeKey?: string | null, now?: number): OfflineAction[];
export function enqueueOfflineAction(action: OfflineAction, storage?: StorageLike | null, scopeKey?: string | null): OfflineAction[];
export function removeOfflineAction(idempotencyKey: string, storage?: StorageLike | null, scopeKey?: string | null): OfflineAction[];
export function clearOfflineQueue(storage?: StorageLike | null, scopeKey?: string | null): void;
export function getOfflineQueueCount(storage?: StorageLike | null, scopeKey?: string | null): number;
export function flushOfflineQueue(
  sender: (item: OfflineAction) => Promise<FlushSenderOutcome>,
  storage?: StorageLike | null,
  scopeKey?: string | null,
): Promise<FlushResult>;
export function flushOfflineQueueBatch(
  batchSender: (items: OfflineAction[]) => Promise<FlushBatchSenderOutcome>,
  storage?: StorageLike | null,
  scopeKey?: string | null,
): Promise<FlushResult>;
