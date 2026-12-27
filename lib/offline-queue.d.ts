export const OFFLINE_QUEUE_KEY: string;
export const OFFLINE_QUEUE_TTL_MS: number;
export const GUEST_RENEWAL_COOKIE: string;
export const OFFLINE_SYNC_RECEIPT_KEY: string;
export const OFFLINE_SYNC_RECEIPT_TTL_MS: number;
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

export interface OfflineSyncResultInput {
  idempotencyKey?: string;
  itemId: string;
  title?: string;
  correct: boolean;
  confidence: "sure" | "unsure" | "guess" | null;
  dueOn: string | null;
  syncedAt?: number;
}

export interface OfflineSyncResultEntry {
  idempotencyKey: string;
  itemId: string;
  title: string;
  correct: boolean;
  confidence: "sure" | "unsure" | "guess" | null;
  dueOn: string | null;
  syncedAt: number;
}

export interface OfflineSyncVersionNoticeInput {
  idempotencyKey: string;
  itemId?: string;
  title?: string;
  versionId?: string;
  syncedAt?: number;
}

export interface OfflineSyncVersionNoticeEntry {
  idempotencyKey: string;
  itemId: string;
  title: string;
  versionId: string;
  syncedAt: number;
}

export interface OfflineSyncReceipt {
  syncedResults: OfflineSyncResultEntry[];
  versionChanged: OfflineSyncVersionNoticeEntry[];
  updatedAt: number | null;
}

export type FlushSenderOutcome =
  | boolean
  | {
      ok: boolean;
      summary?: OfflineSyncResultInput;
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
export function readGuestRenewalCookie(cookieString?: string): string | null;
export function clearGuestRenewalCookie(): void;
export function shouldMigrateGuestQueue(options: {
  previousProfile: string | null | undefined;
  nextProfile: string | null | undefined;
  previousIsAnonymous: boolean;
  nextIsAnonymous: boolean;
  renewalToken: string | null | undefined;
}): boolean;
export function migrateOfflineQueue(
  fromScopeKey: string | null | undefined,
  toScopeKey: string | null | undefined,
  storage?: StorageLike | null,
  now?: number,
): OfflineAction[];
export function syncReceiptStorageKey(scopeKey?: string | null): string;
export function readOfflineQueue(
  storage?: StorageLike | null,
  scopeKey?: string | null,
  now?: number,
): OfflineAction[];
export function enqueueOfflineAction(
  action: OfflineAction,
  storage?: StorageLike | null,
  scopeKey?: string | null,
): OfflineAction[];
export function removeOfflineAction(
  idempotencyKey: string,
  storage?: StorageLike | null,
  scopeKey?: string | null,
): OfflineAction[];
export function clearOfflineQueue(
  storage?: StorageLike | null,
  scopeKey?: string | null,
): void;
export function getOfflineQueueCount(
  storage?: StorageLike | null,
  scopeKey?: string | null,
): number;
export function readOfflineSyncReceipt(
  storage?: StorageLike | null,
  scopeKey?: string | null,
  now?: number,
): OfflineSyncReceipt;
export function appendOfflineSyncReceipt(
  entries: {
    syncedResults?: OfflineSyncResultInput[];
    versionChanged?: OfflineSyncVersionNoticeInput[];
  },
  storage?: StorageLike | null,
  scopeKey?: string | null,
  now?: number,
): OfflineSyncReceipt;
export function clearOfflineSyncReceipt(
  storage?: StorageLike | null,
  scopeKey?: string | null,
): void;
export function getOfflineSyncReceiptCount(
  storage?: StorageLike | null,
  scopeKey?: string | null,
  now?: number,
): number;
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
