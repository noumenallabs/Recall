export const OFFLINE_QUEUE_KEY: string;
export const OFFLINE_QUEUE_TTL_MS: number;
export const GUEST_RENEWAL_COOKIE: string;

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
