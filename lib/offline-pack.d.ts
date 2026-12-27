import type { QuizItem } from "./traps";
import type { StorageLike } from "./offline-queue";

export const OFFLINE_PACK_DB_NAME: string;
export const OFFLINE_PACK_STORE_NAME: string;
export const OFFLINE_PACK_META_KEY: string;
export const OFFLINE_STATE_EVENT: string;
export const OFFLINE_PACK_TTL_MS: number;

export interface OfflineDailyPackMeta {
  count: number;
  cachedAt: number;
  answeredBefore: number;
}

export interface OfflineDailyPackRecord {
  scopeKey: string;
  cachedAt: number;
  answeredBefore: number;
  items: QuizItem[];
}

export interface OfflinePackOptions {
  scopeKey?: string | null;
  idb?: IDBFactory | null;
  storage?: StorageLike | null;
  now?: number;
}

export function normalizeScopeKey(scopeKey?: string | null): string;
export function packMetaStorageKey(scopeKey?: string | null): string;
export function notifyOfflineStateChange(): void;
export function sanitizePackItem(item: unknown): QuizItem | null;
export function readOfflinePackMeta(
  storage?: StorageLike | null,
  scopeKey?: string | null,
  now?: number,
): OfflineDailyPackMeta | null;
export function saveOfflineDailyPack(
  pack: { items: QuizItem[]; answeredBefore?: number; cachedAt?: number },
  options?: Omit<OfflinePackOptions, "now">,
): Promise<OfflineDailyPackRecord | null>;
export function readOfflineDailyPack(
  options?: OfflinePackOptions,
): Promise<OfflineDailyPackRecord | null>;
export function pruneOfflineDailyPackItem(
  itemId: string,
  options?: OfflinePackOptions & { answered?: boolean },
): Promise<OfflineDailyPackRecord | null>;
export function clearOfflineDailyPack(
  options?: Omit<OfflinePackOptions, "now">,
): Promise<void>;
export function purgeAllOfflineDailyPacks(
  options?: Pick<OfflinePackOptions, "idb" | "storage">,
): Promise<void>;
