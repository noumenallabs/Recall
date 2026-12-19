import {createRequire} from 'node:module';
import type {Pool, PoolClient, PoolConfig, QueryResult, QueryResultRow} from 'pg';

export type RuntimeTiming = 'rpc' | 'answer' | 'home' | 'progress' | 'daily';

export type PoolKind = 'auth' | 'review';

export const DEFAULT_AUTH_POOL_MAX = 10;
export const DEFAULT_REVIEW_POOL_MAX = 12;
export const MIN_POOL_MAX = 1;
export const MAX_POOL_MAX = 50;

export const DEFAULT_CONNECTION_TIMEOUT_MS = 5_000;
export const MIN_CONNECTION_TIMEOUT_MS = 500;
export const MAX_CONNECTION_TIMEOUT_MS = 60_000;

export const DEFAULT_IDLE_TIMEOUT_MS = 10_000;
export const MIN_IDLE_TIMEOUT_MS = 1_000;
export const MAX_IDLE_TIMEOUT_MS = 300_000;

export function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!trimmed || !/^-?\d+$/.test(trimmed)) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function resolvePoolConfig(
  kind: PoolKind,
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
): PoolConfig {
  const defaultMax = kind === 'auth' ? DEFAULT_AUTH_POOL_MAX : DEFAULT_REVIEW_POOL_MAX;
  const specificRaw = kind === 'auth' ? env.DATABASE_AUTH_POOL_MAX : env.DATABASE_REVIEW_POOL_MAX;
  const maxRaw = specificRaw !== undefined && specificRaw.trim() !== '' ? specificRaw : env.DATABASE_POOL_MAX;

  return {
    connectionString,
    max: parseBoundedInt(maxRaw, defaultMax, MIN_POOL_MAX, MAX_POOL_MAX),
    connectionTimeoutMillis: parseBoundedInt(
      env.DATABASE_CONNECTION_TIMEOUT_MS,
      DEFAULT_CONNECTION_TIMEOUT_MS,
      MIN_CONNECTION_TIMEOUT_MS,
      MAX_CONNECTION_TIMEOUT_MS,
    ),
    idleTimeoutMillis: parseBoundedInt(
      env.DATABASE_IDLE_TIMEOUT_MS,
      DEFAULT_IDLE_TIMEOUT_MS,
      MIN_IDLE_TIMEOUT_MS,
      MAX_IDLE_TIMEOUT_MS,
    ),
  };
}

type FluidFunctionsModule = {
  attachDatabasePool?: (pool: Pool) => void;
};

const VERCEL_FUNCTIONS_PKG = ['@vercel', 'functions'].join('/');

/**
 * Registers a pg.Pool with Vercel Fluid compute (`@vercel/functions`) when the
 * optional package is present in the runtime environment. Safely no-ops locally
 * or when the package is unavailable.
 */
export function attachFluidDatabasePool(
  pool: Pool,
  loader?: () => FluidFunctionsModule | null | undefined,
): boolean {
  try {
    let mod: FluidFunctionsModule | null | undefined;
    if (loader) {
      mod = loader();
    } else {
      const req = createRequire(import.meta.url);
      mod = req(VERCEL_FUNCTIONS_PKG) as FluidFunctionsModule;
    }
    if (typeof mod?.attachDatabasePool === 'function') {
      mod.attachDatabasePool(pool);
      return true;
    }
    return false;
  } catch (error) {
    const code = errorCode(error);
    if (!loader && code === 'ERR_REQUIRE_ESM') {
      void import(/* webpackIgnore: true */ VERCEL_FUNCTIONS_PKG)
        .then((mod: FluidFunctionsModule) => {
          if (typeof mod?.attachDatabasePool === 'function') {
            mod.attachDatabasePool(pool);
          }
        })
        .catch(() => {});
    }
    return false;
  }
}

export function errorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Claims for a validated user id, as one SQL literal statement.
 * The id is a validated UUID, so inlining the literal is safe; anything else is refused.
 */
export function claimsSql(id: string): string {
  if (!UUID.test(id)) throw new Error('invalid user id');
  return `select set_config('request.jwt.claims','{"sub":"${id.toLowerCase()}"}',true)`;
}

export interface BatchPoolClient {
  query(text: string, values?: readonly unknown[]): Promise<QueryResult | QueryResult[]>;
  release(err?: Error | boolean): void;
}

export interface VerifiedBatchClient {
  query<R extends QueryResultRow = QueryResultRow>(
    sql: string,
    args?: readonly unknown[],
  ): Promise<{rows: R[]}>;
  optionalQuery<R extends QueryResultRow = QueryResultRow>(
    sql: string,
    args?: readonly unknown[],
  ): Promise<{rows: R[]} | null>;
}

export interface VerifiedBatchOptions {
  timing?: RuntimeTiming;
  /**
   * Opens the transaction as `BEGIN READ ONLY` by default. Pass `false` only when
   * a batch includes a helper that writes (e.g. `traps.onboarding_state()`).
   */
  readOnly?: boolean;
  /** Elapsed milliseconds already spent authenticating the caller (for perf logs). */
  authMs?: number;
  /** Override `RECALL_PERF_LOGS` check for tests/benchmarks. */
  perfLogs?: boolean;
  /** Optional logger sink for `recall_rpc_timing` events (defaults to `console.info`). */
  logInfo?: (line: string) => void;
}

/**
 * Checks out one PoolClient, opens one transaction with transaction-local
 * `request.jwt.claims`, runs multiple statements sequentially on that same
 * connection (with PostgreSQL SAVEPOINT guards for optional `42883` queries),
 * and commits before releasing the client.
 */
export async function executeVerifiedBatch<T>(
  connect: () => Promise<BatchPoolClient | PoolClient>,
  userId: string,
  run: (batch: VerifiedBatchClient) => Promise<T>,
  options: VerifiedBatchOptions = {},
): Promise<T> {
  const {
    timing,
    readOnly = true,
    authMs = 0,
    perfLogs = process.env.RECALL_PERF_LOGS === '1',
    logInfo = console.info,
  } = options;
  const log = Boolean(timing) && perfLogs;
  const start = log ? performance.now() : 0;
  let pool = 0,
    claims = 0,
    db = 0,
    commit = 0,
    ok = false;
  let c: BatchPoolClient | PoolClient | undefined;
  let broken = false;

  try {
    let mark = log ? performance.now() : 0;
    c = await connect();
    if (log) {
      pool = performance.now() - mark;
      mark = performance.now();
    }

    const beginStmt = readOnly ? 'begin read only' : 'begin';
    await c.query(`${beginStmt}; ${claimsSql(userId)}`);
    if (log) {
      claims = performance.now() - mark;
      mark = performance.now();
    }

    let savepointSeq = 0;
    const client = c;
    const batch: VerifiedBatchClient = {
      async query<R extends QueryResultRow = QueryResultRow>(
        sql: string,
        args?: readonly unknown[],
      ): Promise<{rows: R[]}> {
        const res = args?.length
          ? await client.query(sql, [...args])
          : await client.query(sql);
        const result = Array.isArray(res) ? res[res.length - 1] : res;
        return {rows: (result?.rows ?? []) as R[]};
      },

      async optionalQuery<R extends QueryResultRow = QueryResultRow>(
        sql: string,
        args?: readonly unknown[],
      ): Promise<{rows: R[]} | null> {
        if (sql.includes(';')) throw new Error('optionalQuery takes a single statement');
        const sp = `recall_opt_${savepointSeq++}`;
        if (!args?.length) {
          try {
            const res = await client.query(
              `savepoint ${sp}; ${sql}; release savepoint ${sp}`,
            );
            const result = Array.isArray(res) ? res[1] : res;
            return {rows: (result?.rows ?? []) as R[]};
          } catch (error) {
            if (errorCode(error) === '42883') {
              await client.query(`rollback to savepoint ${sp}; release savepoint ${sp}`);
              return null;
            }
            throw error;
          }
        }

        await client.query(`savepoint ${sp}`);
        try {
          const res = await client.query(sql, [...args]);
          await client.query(`release savepoint ${sp}`);
          const result = Array.isArray(res) ? res[res.length - 1] : res;
          return {rows: (result?.rows ?? []) as R[]};
        } catch (error) {
          if (errorCode(error) === '42883') {
            await client.query(`rollback to savepoint ${sp}; release savepoint ${sp}`);
            return null;
          }
          throw error;
        }
      },
    };

    const result = await run(batch);
    if (log) {
      db = performance.now() - mark;
      mark = performance.now();
    }

    await c.query('commit');
    if (log) commit = performance.now() - mark;
    ok = true;
    return result;
  } catch (error) {
    if (c) {
      try {
        await c.query('rollback');
      } catch {
        broken = true;
      }
    }
    throw error;
  } finally {
    c?.release(broken);
    if (log) {
      const ms = (n: number) => Math.round(n * 10) / 10;
      const total = authMs + (performance.now() - start);
      // Static labels and durations only: no URLs, IDs, IPs or request payloads.
      logInfo(
        JSON.stringify({
          event: 'recall_rpc_timing',
          op: timing,
          ok,
          batch: true,
          authMs: ms(authMs),
          poolMs: ms(pool),
          claimsMs: ms(claims),
          dbMs: ms(db),
          commitMs: ms(commit),
          totalMs: ms(total),
        }),
      );
    }
  }
}
