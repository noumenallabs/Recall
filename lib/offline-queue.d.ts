export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface OfflineAction {
  idempotencyKey: string;
  kind: string;
  payload: unknown;
  queuedAt?: number;
}

export const OFFLINE_QUEUE_KEY: string;
export function readOfflineQueue(storage?: StorageLike | null): OfflineAction[];
export function enqueueOfflineAction(action: OfflineAction, storage?: StorageLike | null): OfflineAction[];
export function removeOfflineAction(idempotencyKey: string, storage?: StorageLike | null): OfflineAction[];
export function getOfflineQueueCount(storage?: StorageLike | null): number;
export function flushOfflineQueue(
  sender: (action: OfflineAction) => Promise<boolean>,
  storage?: StorageLike | null,
): Promise<{sent: number; failed: number; remaining: number}>;
