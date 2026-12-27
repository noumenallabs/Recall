// Server-side Anki .apkg packaged deck reader and writer using Node built-ins
// (node:worker_threads, node:sqlite, node:zlib, node:crypto, node:fs/promises, node:os). Zero external dependencies.

import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";
import type { Transferable } from "node:worker_threads";
import { deflateRaw } from "node:zlib";
import { MAX_APKG_BYTES, MAX_IMPORT_ROWS } from "./bulk-import.ts";
import type { ParsedImportRow } from "./bulk-import.ts";

const deflateRawAsync = promisify(deflateRaw);

export type ApkgErrorCode =
  | "FILE_TOO_LARGE"
  | "INVALID_ZIP"
  | "UNSUPPORTED_COMPRESSION"
  | "MISSING_COLLECTION"
  | "INVALID_DATABASE"
  | "EMPTY_DECK";

export class ApkgError extends Error {
  code: ApkgErrorCode;
  recovery: string;
  constructor(code: ApkgErrorCode, message: string, recovery: string) {
    super(message);
    this.name = "ApkgError";
    this.code = code;
    this.recovery = recovery;
  }
}

export type ApkgExportConcept = {
  conceptId?: string;
  title: string;
  subject: string;
  timesLogged?: number;
  sureCorrect?: number;
  clearedAt?: string | null;
  rationale?: string | null;
};

export type ParsedApkgDeck = {
  deckName: string;
  cards: ParsedImportRow[];
  totalFound: number;
  truncated: boolean;
};

export type ParseApkgOptions = {
  isolate?: boolean;
  timeoutMs?: number;
};

// ---------- Minimal standard ZIP writer (STORE + DEFLATE) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export async function createZipBuffer(
  files: { name: string; data: Buffer }[],
): Promise<Buffer> {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    const compressed = await deflateRawAsync(file.data);
    const useDeflate = compressed.length < file.data.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : file.data;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(file.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(file.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

// ---------- Bounded Worker Thread Pool ----------

const WORKER_FILENAME = "anki-apkg-worker.mjs";
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_PARSE_TIMEOUT_MS = 4000;

function defaultMaxWorkers(): number {
  const cpus =
    typeof availableParallelism === "function" ? availableParallelism() : 2;
  return Math.max(1, Math.min(4, Math.floor(cpus / 2)));
}

function resolveWorkerScriptPath(): string {
  try {
    const moduleDir = dirname(fileURLToPath(import.meta.url));
    const sibling = join(moduleDir, WORKER_FILENAME);
    if (existsSync(sibling)) return sibling;
  } catch {
    // Bundled runtimes may rewrite import.meta.url to a non-file URL.
  }
  const fromCwd = join(process.cwd(), "lib", WORKER_FILENAME);
  if (existsSync(fromCwd)) return fromCwd;
  throw new Error(`Could not locate ${WORKER_FILENAME}`);
}

type WorkerErrorPayload =
  | {
      isApkgError: true;
      code: ApkgErrorCode;
      message: string;
      recovery: string;
    }
  | { isApkgError: false; message: string };

type WorkerMessage =
  | { type: "workDir"; id: number; workDir: string }
  | { type: "result"; id: number; ok: true; data: unknown }
  | { type: "result"; id: number; ok: false; error: WorkerErrorPayload };

export type AnkiWorkerRunOptions = {
  timeoutMs?: number;
  timeoutError?: () => Error;
};

type PendingJob = {
  id: number;
  payload: Record<string, unknown>;
  transferList?: readonly Transferable[];
  timeoutMs?: number;
  timeoutError?: () => Error;
  timer: ReturnType<typeof setTimeout> | null;
  workDir: string | null;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

type WorkerEntry = {
  worker: Worker;
  busy: boolean;
  closing: boolean;
  idleTimer: ReturnType<typeof setTimeout> | null;
  activeJob: PendingJob | null;
};

export type AnkiWorkerPoolOptions = {
  maxWorkers?: number;
  idleTimeoutMs?: number;
  workerScriptPath?: string;
};

export class AnkiWorkerPool {
  private readonly maxWorkers: number;
  private readonly idleTimeoutMs: number;
  private readonly workerScriptPath: string | null;
  private readonly workers = new Set<WorkerEntry>();
  private readonly queue: PendingJob[] = [];
  private nextJobId = 1;

  constructor(options: AnkiWorkerPoolOptions = {}) {
    this.maxWorkers = Math.max(
      1,
      Math.floor(options.maxWorkers ?? defaultMaxWorkers()),
    );
    this.idleTimeoutMs = Math.max(
      10,
      Math.floor(options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS),
    );
    this.workerScriptPath = options.workerScriptPath ?? null;
  }

  run<T>(
    payload: Record<string, unknown>,
    transferList?: readonly Transferable[],
    options?: AnkiWorkerRunOptions,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        id: this.nextJobId++,
        payload,
        transferList,
        timeoutMs: options?.timeoutMs,
        timeoutError: options?.timeoutError,
        timer: null,
        workDir: null,
        resolve: resolve as (value: unknown) => void,
        reject,
      });
      this.drainQueue();
    });
  }

  stats(): {
    activeWorkers: number;
    busyWorkers: number;
    queuedJobs: number;
    maxWorkers: number;
  } {
    let busyWorkers = 0;
    for (const entry of this.workers) {
      if (entry.busy) busyWorkers++;
    }
    return {
      activeWorkers: this.workers.size,
      busyWorkers,
      queuedJobs: this.queue.length,
      maxWorkers: this.maxWorkers,
    };
  }

  async shutdown(): Promise<void> {
    const terminations: Promise<number>[] = [];
    for (const entry of this.workers) {
      entry.closing = true;
      if (entry.idleTimer) {
        clearTimeout(entry.idleTimer);
        entry.idleTimer = null;
      }
      if (entry.activeJob?.timer) {
        clearTimeout(entry.activeJob.timer);
        entry.activeJob.timer = null;
      }
      terminations.push(entry.worker.terminate());
    }
    this.workers.clear();
    while (this.queue.length > 0) {
      const job = this.queue.shift()!;
      if (job.timer) {
        clearTimeout(job.timer);
        job.timer = null;
      }
      job.reject(new Error("Anki worker pool shut down before job started."));
    }
    await Promise.allSettled(terminations);
  }

  private drainQueue(): void {
    while (this.queue.length > 0) {
      let target: WorkerEntry | null = null;
      for (const entry of this.workers) {
        if (!entry.busy && !entry.closing) {
          target = entry;
          break;
        }
      }
      if (!target && this.workers.size < this.maxWorkers) {
        target = this.spawnWorker();
      }
      if (!target) break;

      const job = this.queue.shift()!;
      this.dispatch(target, job);
    }
  }

  private spawnWorker(): WorkerEntry {
    const scriptPath = this.workerScriptPath ?? resolveWorkerScriptPath();
    // Use Reflect.construct so Next.js 16 Turbopack does not statically glob the entire project
    // directory for dynamic Worker entry points; outputFileTracingIncludes packages the worker file.
    const worker = Reflect.construct(Worker, [scriptPath]) as Worker;
    const entry: WorkerEntry = {
      worker,
      busy: false,
      closing: false,
      idleTimer: null,
      activeJob: null,
    };
    this.workers.add(entry);

    worker.on("message", (msg: WorkerMessage) => {
      if (entry.closing) return;
      if (msg.type === "workDir") {
        if (entry.activeJob && entry.activeJob.id === msg.id) {
          entry.activeJob.workDir = msg.workDir;
        }
        return;
      }
      if (msg.type === "result") {
        const job = entry.activeJob;
        if (!job || job.id !== msg.id) return;
        if (job.timer) {
          clearTimeout(job.timer);
          job.timer = null;
        }
        entry.activeJob = null;
        entry.busy = false;

        if (this.queue.length > 0) {
          this.drainQueue();
        } else {
          this.markIdle(entry);
        }

        if (msg.ok) {
          job.resolve(msg.data);
        } else if (msg.error.isApkgError) {
          job.reject(
            new ApkgError(
              msg.error.code,
              msg.error.message,
              msg.error.recovery,
            ),
          );
        } else {
          job.reject(new Error(msg.error.message));
        }
      }
    });

    worker.on("error", (err: Error) => {
      void this.handleWorkerCrash(entry, err);
    });

    worker.on("exit", (code: number) => {
      if (entry.closing) return;
      void this.handleWorkerCrash(
        entry,
        new Error(`Anki worker exited unexpectedly with code ${code}`),
      );
    });

    return entry;
  }

  private dispatch(entry: WorkerEntry, job: PendingJob): void {
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    entry.busy = true;
    entry.activeJob = job;
    entry.worker.ref();

    if (job.timeoutMs !== undefined) {
      job.timer = setTimeout(
        () => {
          void this.handleJobTimeout(entry, job);
        },
        Math.max(1, job.timeoutMs),
      );
    }

    try {
      entry.worker.postMessage(
        { id: job.id, ...job.payload },
        job.transferList,
      );
    } catch (err) {
      if (job.timer) {
        clearTimeout(job.timer);
        job.timer = null;
      }
      entry.activeJob = null;
      entry.busy = false;
      if (this.queue.length > 0) {
        this.drainQueue();
      } else {
        this.markIdle(entry);
      }
      job.reject(err);
    }
  }

  private markIdle(entry: WorkerEntry): void {
    if (entry.closing) return;
    entry.worker.unref();
    if (entry.idleTimer) clearTimeout(entry.idleTimer);
    entry.idleTimer = setTimeout(() => {
      if (entry.busy || entry.closing) return;
      entry.closing = true;
      entry.idleTimer = null;
      this.workers.delete(entry);
      void entry.worker.terminate().catch(() => {});
    }, this.idleTimeoutMs);
    entry.idleTimer.unref();
  }

  private async handleJobTimeout(
    entry: WorkerEntry,
    job: PendingJob,
  ): Promise<void> {
    if (entry.closing || entry.activeJob !== job) return;
    entry.closing = true;
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    if (job.timer) {
      clearTimeout(job.timer);
      job.timer = null;
    }
    this.workers.delete(entry);
    entry.activeJob = null;
    entry.busy = false;

    // Spawn a replacement worker for any queued jobs while terminating the timed-out worker.
    this.drainQueue();

    await entry.worker.terminate().catch(() => {});
    if (job.workDir) {
      await rm(job.workDir, { recursive: true, force: true }).catch(() => {});
    }
    job.reject(
      job.timeoutError
        ? job.timeoutError()
        : new Error("Anki worker job timed out."),
    );
  }

  private async handleWorkerCrash(
    entry: WorkerEntry,
    err: Error,
  ): Promise<void> {
    if (entry.closing) return;
    entry.closing = true;
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    this.workers.delete(entry);

    const job = entry.activeJob;
    entry.activeJob = null;
    entry.busy = false;
    if (job?.timer) {
      clearTimeout(job.timer);
      job.timer = null;
    }

    // Spawn a replacement worker immediately for any queued jobs.
    this.drainQueue();

    if (job) {
      if (job.workDir) {
        await rm(job.workDir, { recursive: true, force: true }).catch(() => {});
      }
      job.reject(err);
    }
  }
}

export function createAnkiWorkerPool(
  options?: AnkiWorkerPoolOptions,
): AnkiWorkerPool {
  return new AnkiWorkerPool(options);
}

let defaultPool: AnkiWorkerPool | null = null;

function getDefaultPool(): AnkiWorkerPool {
  if (!defaultPool) {
    defaultPool = new AnkiWorkerPool();
  }
  return defaultPool;
}

// ---------- .apkg Parser ----------

/**
 * Parses an Anki .apkg archive buffer into sanitized card rows with tags and optional review metadata.
 * Offloads ZIP inspection, SQLite schema validation, bounded SQLite queries, HTML stripping, and note counting
 * to a bounded worker thread pool.
 */
export async function parseApkgBuffer(
  buffer: Buffer,
  maxRows = MAX_IMPORT_ROWS,
  options: ParseApkgOptions = {},
): Promise<ParsedApkgDeck> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ApkgError(
      "INVALID_ZIP",
      "The uploaded .apkg file is empty.",
      "Choose a non-empty .apkg or .tsv file exported from Anki.",
    );
  }
  if (buffer.length > MAX_APKG_BYTES) {
    throw new ApkgError(
      "FILE_TOO_LARGE",
      "This .apkg file exceeds the 10 MB limit.",
      "Export a single deck without media, or export notes as a .tsv text file (up to 1 MB).",
    );
  }

  // Copy into a dedicated unpooled ArrayBuffer so transferring never detaches the caller's Buffer or Node's slab pool.
  const copy = new Uint8Array(buffer.byteLength);
  copy.set(buffer);

  const timeoutMs =
    options.timeoutMs ??
    (options.isolate ? DEFAULT_PARSE_TIMEOUT_MS : undefined);
  const runOptions: AnkiWorkerRunOptions | undefined =
    timeoutMs !== undefined
      ? {
          timeoutMs,
          timeoutError: () =>
            new ApkgError(
              "INVALID_DATABASE",
              "Parsing this .apkg database took too long and was stopped.",
              "Export a smaller deck from Anki or export notes as a .tsv text file.",
            ),
        }
      : undefined;

  return await getDefaultPool().run<ParsedApkgDeck>(
    { op: "parse", buffer: copy.buffer, maxRows },
    [copy.buffer],
    runOptions,
  );
}

// ---------- .apkg Writer ----------

const CONCEPT_CHUNK_SIZE = 500;

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function encodeLargeConceptsToArrayBuffer(
  concepts: readonly ApkgExportConcept[],
): Promise<ArrayBuffer> {
  const parts: Buffer[] = [];
  let totalBytes = 0;
  for (let i = 0; i < concepts.length; i += CONCEPT_CHUNK_SIZE) {
    const end = Math.min(i + CONCEPT_CHUNK_SIZE, concepts.length);
    const sliceJson = JSON.stringify(concepts.slice(i, end));
    const isFirst = i === 0;
    const isLast = end === concepts.length;
    const fragment =
      (isFirst ? "[" : ",") + sliceJson.slice(1, -1) + (isLast ? "]" : "");
    const chunkBuf = Buffer.from(fragment, "utf8");
    parts.push(chunkBuf);
    totalBytes += chunkBuf.byteLength;
    if (!isLast) {
      await yieldToEventLoop();
    }
  }
  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    offset += part.byteLength;
  }
  return combined.buffer;
}

/**
 * Generates a valid packaged Anki .apkg buffer containing a SQLite collection.anki2
 * with structured front prompts, back rationales/summaries, and hierarchical recall/subject tags.
 * Offloads SQLite DDL, SHA hashing, transactional inserts, and ZIP assembly to a bounded worker thread pool.
 */
export async function buildApkgBuffer(
  concepts: readonly ApkgExportConcept[],
  options: { deckName?: string; nowMs?: number } = {},
): Promise<Buffer> {
  const safeConcepts = Array.isArray(concepts) ? concepts : [];
  const safeOptions = {
    deckName: options.deckName,
    nowMs: options.nowMs,
  };

  let ab: ArrayBuffer;
  if (safeConcepts.length > CONCEPT_CHUNK_SIZE) {
    const conceptsJsonBuffer =
      await encodeLargeConceptsToArrayBuffer(safeConcepts);
    ab = await getDefaultPool().run<ArrayBuffer>(
      {
        op: "build",
        conceptsJsonBuffer,
        options: safeOptions,
      },
      [conceptsJsonBuffer],
    );
  } else {
    ab = await getDefaultPool().run<ArrayBuffer>({
      op: "build",
      concepts: safeConcepts,
      options: safeOptions,
    });
  }
  return Buffer.from(ab);
}
