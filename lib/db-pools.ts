import 'server-only';
import { Pool, type PoolConfig } from 'pg';

export interface DbPoolConfig {
  authPoolMax: number;
  reviewPoolMax: number;
  connectionTimeoutMillis: number;
  queryTimeoutMs: number;
  idleTimeoutMillis: number;
}

export const DB_POOL_BOUNDS = {
  authPoolMax: { default: 6, min: 1, max: 32 },
  reviewPoolMax: { default: 10, min: 1, max: 64 },
  connectionTimeoutMillis: { default: 5_000, min: 50, max: 60_000 },
  queryTimeoutMs: { default: 10_000, min: 50, max: 120_000 },
  idleTimeoutMillis: { default: 10_000, min: 1_000, max: 300_000 },
} as const;

export const DEFAULT_DB_POOL_CONFIG: Readonly<DbPoolConfig> = Object.freeze({
  authPoolMax: DB_POOL_BOUNDS.authPoolMax.default,
  reviewPoolMax: DB_POOL_BOUNDS.reviewPoolMax.default,
  connectionTimeoutMillis: DB_POOL_BOUNDS.connectionTimeoutMillis.default,
  queryTimeoutMs: DB_POOL_BOUNDS.queryTimeoutMs.default,
  idleTimeoutMillis: DB_POOL_BOUNDS.idleTimeoutMillis.default,
});

function parseBoundedInt(
  raw: string | undefined,
  bounds: { readonly default: number; readonly min: number; readonly max: number },
): number {
  if (raw === undefined) return bounds.default;
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return bounds.default;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed)) return bounds.default;
  if (parsed < bounds.min) return bounds.min;
  if (parsed > bounds.max) return bounds.max;
  return parsed;
}

/**
 * Parses and clamps optional `RECALL_DB_*` environment overrides with safe defaults.
 * Uses client-side `connectionTimeoutMillis`, `query_timeout`, and `idleTimeoutMillis`
 * so Neon `-pooler` transaction pooling remains fully compatible.
 */
export function resolveDbPoolConfig(
  env: Record<string, string | undefined> = process.env,
): DbPoolConfig {
  return {
    authPoolMax: parseBoundedInt(env.RECALL_DB_AUTH_POOL_MAX, DB_POOL_BOUNDS.authPoolMax),
    reviewPoolMax: parseBoundedInt(env.RECALL_DB_REVIEW_POOL_MAX, DB_POOL_BOUNDS.reviewPoolMax),
    connectionTimeoutMillis: parseBoundedInt(
      env.RECALL_DB_CONNECT_TIMEOUT_MS,
      DB_POOL_BOUNDS.connectionTimeoutMillis,
    ),
    queryTimeoutMs: parseBoundedInt(env.RECALL_DB_QUERY_TIMEOUT_MS, DB_POOL_BOUNDS.queryTimeoutMs),
    idleTimeoutMillis: parseBoundedInt(env.RECALL_DB_IDLE_TIMEOUT_MS, DB_POOL_BOUNDS.idleTimeoutMillis),
  };
}

type PoolLabel = 'authDb' | 'reviewDb';

function attachPoolErrorListener(pool: Pool, label: PoolLabel): void {
  if (typeof pool.on !== 'function') return;
  pool.on('error', (error: Error & { code?: string }) => {
    const code = typeof error?.code === 'string' ? error.code : undefined;
    // Static labels and error code only: never log connection strings, credentials, or query payloads.
    console.error(
      JSON.stringify({
        event: 'recall_db_pool_error',
        pool: label,
        ...(code ? { code } : {}),
      }),
    );
  });
}

function buildPoolOptions(
  connectionString: string,
  max: number,
  pipeline: boolean,
  cfg: DbPoolConfig,
): PoolConfig {
  return {
    connectionString,
    max,
    pipeline,
    connectionTimeoutMillis: cfg.connectionTimeoutMillis,
    query_timeout: cfg.queryTimeoutMs,
    idleTimeoutMillis: cfg.idleTimeoutMillis,
  };
}

interface CachedPool {
  connectionString: string;
  pool: Pool;
}

let cachedAuth: CachedPool | undefined;
let cachedReview: CachedPool | undefined;

export function getAuthPool(
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
): Pool {
  if (cachedAuth && cachedAuth.connectionString === connectionString) {
    return cachedAuth.pool;
  }
  const cfg = resolveDbPoolConfig(env);
  const authDb = new Pool(buildPoolOptions(connectionString, cfg.authPoolMax, false, cfg));
  attachPoolErrorListener(authDb, 'authDb');
  cachedAuth = { connectionString, pool: authDb };
  return authDb;
}

export function getReviewPool(
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
): Pool {
  if (cachedReview && cachedReview.connectionString === connectionString) {
    return cachedReview.pool;
  }
  const cfg = resolveDbPoolConfig(env);
  const reviewDb = new Pool(buildPoolOptions(connectionString, cfg.reviewPoolMax, true, cfg));
  attachPoolErrorListener(reviewDb, 'reviewDb');
  cachedReview = { connectionString, pool: reviewDb };
  return reviewDb;
}

export function getDbPools(
  cfg: { authDb: string; reviewDb: string },
  env: Record<string, string | undefined> = process.env,
): { authDb: Pool; reviewDb: Pool } {
  return {
    authDb: getAuthPool(cfg.authDb, env),
    reviewDb: getReviewPool(cfg.reviewDb, env),
  };
}

export function resetDbPoolsForTest(): void {
  cachedAuth = undefined;
  cachedReview = undefined;
}
