export interface PipelineClient {
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: unknown[]; command?: string }>;
  release(err?: Error | boolean): void;
  on?(event: "error", listener: (err: Error) => void): unknown;
  removeListener?(event: "error", listener: (err: Error) => void): unknown;
  _queryable?: boolean;
  _txStatus?: string | null;
}

export interface PipelinedStatement {
  sql: string;
  args?: unknown[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PG_SQLSTATE = /^[0-9A-Z]{5}$/;

export function errorCode(error: unknown): string | undefined {
  return typeof error === "object" &&
    error &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
    ? (error as { code: string }).code
    : undefined;
}

// Claims for a validated user id, as one SQL literal statement. The id is a validated uuid,
// so the literal is safe to inline; anything else is refused.
export function claimsSql(id: string): string {
  if (!UUID.test(id)) throw new Error("invalid user id");
  return `select set_config('request.jwt.claims','{"sub":"${id.toLowerCase()}"}',true)`;
}

export function isConnectionOrProtocolError(error: unknown): boolean {
  const code = errorCode(error);
  if (!code || !PG_SQLSTATE.test(code)) return true;
  // Class 08 = Connection Exception; 57P01/57P02/57P03 = admin/crash/cannot_connect_now.
  return code.startsWith("08") || code.startsWith("57P");
}

/**
 * Runs one parameterized statement as the verified user in a single pipelined TCP exchange:
 * `begin; set_config(...)`, the parameterized statement, and `commit` are dispatched
 * synchronously on a `pipeline: true` PoolClient before awaiting settlement.
 */
export async function runVerifiedPipelined<T>(
  connect: () => Promise<PipelineClient>,
  userId: string,
  sql: string,
  args: unknown[],
  hooks?: {
    onConnected?: () => void;
    onSettled?: () => void;
  },
): Promise<{ rows: T[] }> {
  const beginSql = `begin; ${claimsSql(userId)}`;
  const c = await connect();
  hooks?.onConnected?.();
  let broken = false;
  let settled = false;
  const onError = () => {
    broken = true;
  };
  c.on?.("error", onError);
  let pBegin: Promise<{ rows: unknown[]; command?: string }> | undefined;
  let pQuery: Promise<{ rows: unknown[]; command?: string }> | undefined;
  try {
    pBegin = c.query(beginSql);
    pQuery = c.query(sql, args);
    const pCommit = c.query("commit");
    const [beginRes, queryRes, commitRes] = await Promise.allSettled([
      pBegin,
      pQuery,
      pCommit,
    ]);
    settled = true;
    hooks?.onSettled?.();

    const rejected = [beginRes, queryRes, commitRes].filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );

    if (rejected.length === 0) {
      if (c._queryable === false) broken = true;
      return {
        rows: (queryRes as PromiseFulfilledResult<{ rows: unknown[] }>).value
          .rows as T[],
      };
    }

    if (
      c._queryable === false ||
      rejected.some((r) => isConnectionOrProtocolError(r.reason))
    ) {
      broken = true;
    }

    // Issue rollback only if the transaction may remain open and un-committed on a healthy client.
    // When statement 2 fails with a SQL error in PostgreSQL, the pipelined `commit` resolves as
    // a rollback of the aborted transaction (`commitRes.status === 'fulfilled'`).
    if (
      !broken &&
      beginRes.status === "fulfilled" &&
      commitRes.status === "rejected" &&
      c._txStatus !== "I"
    ) {
      try {
        await c.query("rollback");
      } catch {
        broken = true;
      }
    }

    throw rejected[0].reason;
  } catch (error) {
    if (!settled) {
      pBegin?.catch(() => {});
      pQuery?.catch(() => {});
      broken = true;
    }
    throw error;
  } finally {
    if (!broken) c.removeListener?.("error", onError);
    c.release(broken);
  }
}

/**
 * Runs multiple parameterized statements as the verified user in a single pipelined TCP
 * exchange: `begin; set_config(...)`, each statement with its arguments, and `commit` are
 * dispatched synchronously on a `pipeline: true` PoolClient before awaiting settlement.
 */
export async function runVerifiedPipelinedBatch(
  connect: () => Promise<PipelineClient>,
  userId: string,
  statements: readonly PipelinedStatement[],
  hooks?: {
    onConnected?: () => void;
    onSettled?: () => void;
  },
): Promise<{ rows: unknown[] }[]> {
  if (statements.length === 0)
    throw new Error("asVerifiedPipelinedBatch requires at least one statement");
  const beginSql = `begin; ${claimsSql(userId)}`;
  const c = await connect();
  hooks?.onConnected?.();
  let broken = false;
  let settled = false;
  const onError = () => {
    broken = true;
  };
  c.on?.("error", onError);
  const pending: Promise<{ rows: unknown[]; command?: string }>[] = [];
  try {
    const pBegin = c.query(beginSql);
    pending.push(pBegin);
    for (const stmt of statements) {
      const pStmt =
        stmt.args === undefined
          ? c.query(stmt.sql)
          : c.query(stmt.sql, stmt.args);
      pending.push(pStmt);
    }
    const pCommit = c.query("commit");
    pending.push(pCommit);

    const settledAll = await Promise.allSettled(pending);
    settled = true;
    hooks?.onSettled?.();

    const beginRes = settledAll[0];
    const stmtRes = settledAll.slice(1, 1 + statements.length);
    const commitRes = settledAll[1 + statements.length];
    const rejected = settledAll.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );

    if (rejected.length === 0) {
      if (c._queryable === false) broken = true;
      return stmtRes.map((r) => ({
        rows: (r as PromiseFulfilledResult<{ rows: unknown[] }>).value.rows,
      }));
    }

    if (
      c._queryable === false ||
      rejected.some((r) => isConnectionOrProtocolError(r.reason))
    ) {
      broken = true;
    }

    // Issue rollback only if the transaction may remain open and un-committed on a healthy client.
    // When a statement fails with a SQL error in PostgreSQL, the pipelined `commit` resolves as
    // a rollback of the aborted transaction (`commitRes.status === 'fulfilled'`).
    if (
      !broken &&
      beginRes.status === "fulfilled" &&
      commitRes.status === "rejected" &&
      c._txStatus !== "I"
    ) {
      try {
        await c.query("rollback");
      } catch {
        broken = true;
      }
    }

    throw rejected[0].reason;
  } catch (error) {
    if (!settled) {
      for (const p of pending) p.catch(() => {});
      broken = true;
    }
    throw error;
  } finally {
    if (!broken) c.removeListener?.("error", onError);
    c.release(broken);
  }
}

/**
 * Runs multiple parameter-free constant statements as the verified user in a single
 * simple-protocol round trip (`begin; set_config(...); sql1; sql2; ...; commit`) on
 * one PoolClient checkout. Each entry in `sqls` must be a single constant statement
 * from this codebase (never user input).
 */
export async function runVerifiedOnceBatch(
  connect: () => Promise<PipelineClient>,
  userId: string,
  sqls: readonly string[],
  hooks?: {
    onConnected?: () => void;
    onSettled?: () => void;
  },
): Promise<{ rows: unknown[] }[]> {
  if (sqls.length === 0)
    throw new Error("asVerifiedOnceBatch requires at least one statement");
  for (const sql of sqls) {
    if (sql.includes(";"))
      throw new Error("asVerifiedOnceBatch takes single statements");
  }
  const batchSql = `begin; ${claimsSql(userId)}; ${sqls.join("; ")}; commit`;
  const c = await connect();
  hooks?.onConnected?.();
  let broken = false;
  const onError = () => {
    broken = true;
  };
  c.on?.("error", onError);
  try {
    const results = (await c.query(batchSql)) as unknown as {
      rows: unknown[];
    }[];
    hooks?.onSettled?.();
    if (c._queryable === false) broken = true;
    return results
      .slice(2, 2 + sqls.length)
      .map((r) => ({ rows: r?.rows ?? [] }));
  } catch (error) {
    hooks?.onSettled?.();
    if (c._queryable === false || isConnectionOrProtocolError(error)) {
      broken = true;
    } else {
      // A failed statement leaves the transaction open and aborted; the commit after it never ran.
      try {
        await c.query("rollback");
      } catch {
        broken = true;
      }
    }
    throw error;
  } finally {
    if (!broken) c.removeListener?.("error", onError);
    c.release(broken);
  }
}
