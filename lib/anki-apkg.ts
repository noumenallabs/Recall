// Server-side Anki .apkg packaged deck reader and writer using Node built-ins
// (node:worker_threads, node:sqlite, node:zlib, node:crypto, node:fs/promises, node:os). Zero external dependencies.

import {existsSync} from 'node:fs';
import {rm} from 'node:fs/promises';
import {availableParallelism} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {Worker} from 'node:worker_threads';
import type {Transferable} from 'node:worker_threads';
import {deflateRaw} from 'node:zlib';
import {MAX_APKG_BYTES, MAX_IMPORT_ROWS} from './bulk-import.ts';
import type {ParsedImportRow} from './bulk-import.ts';

const deflateRawAsync = promisify(deflateRaw);

export type ApkgErrorCode =
  | 'FILE_TOO_LARGE'
  | 'INVALID_ZIP'
  | 'UNSUPPORTED_COMPRESSION'
  | 'MISSING_COLLECTION'
  | 'INVALID_DATABASE'
  | 'EMPTY_DECK'
  | 'QUEUE_FULL';

export class ApkgError extends Error {
  code: ApkgErrorCode;
  recovery: string;
  constructor(code: ApkgErrorCode, message: string, recovery: string) {
    super(message);
    this.name = 'ApkgError';
    this.code = code;
    this.recovery = recovery;
  }
}

export type ApkgExportConcept = {
  kind?: 'concept' | 'question' | 'flashcard';
  conceptId?: string;
  itemId?: string;
  cardId?: string;
  cardType?: 'basic' | 'cloze';
  front?: string;
  back?: string;
  title: string;
  subject: string;
  timesLogged?: number;
  sureCorrect?: number;
  clearedAt?: string | null;
  rationale?: string | null;
  stem?: string | null;
  correctAnswer?: string | null;
  explanation?: string | null;
  personalNote?: string | null;
  intervalDays?: number | null;
  dueOn?: string | null;
  reps?: number | null;
  lapses?: number | null;
  lastAt?: string | null;
  sources?: readonly string[];
  bookmarkTags?: readonly string[];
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
  signal?: AbortSignal;
};

export type BuildApkgOptions = {
  deckName?: string;
  subdecks?: boolean;
  preserveSchedule?: boolean;
  nowMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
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

export async function createZipBuffer(files: {name: string; data: Buffer}[]): Promise<Buffer> {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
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

const WORKER_FILENAME = 'anki-apkg-worker.mjs';
const DEFAULT_IDLE_TIMEOUT_MS = 30_000;
const DEFAULT_PARSE_TIMEOUT_MS = 4000;
const DEFAULT_BUILD_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_QUEUE_SIZE = 16;
const DEFAULT_MAX_QUEUED_BYTES = 32 * 1024 * 1024; // 32 MB

function createQueueFullError(): ApkgError {
  return new ApkgError(
    'QUEUE_FULL',
    'The Anki processing queue is currently at capacity.',
    'Wait a few seconds and try your Anki import or export again.',
  );
}

function toAbortError(signal: AbortSignal): Error {
  const reason = signal.reason;
  if (reason instanceof Error) return reason;
  const err = new Error(typeof reason === 'string' && reason ? reason : 'The Anki operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function estimateTransferBytes(transferList?: readonly Transferable[]): number {
  if (!transferList || transferList.length === 0) return 0;
  let total = 0;
  for (const item of transferList) {
    if (item instanceof ArrayBuffer) {
      total += item.byteLength;
    }
  }
  return total;
}

function defaultMaxWorkers(): number {
  const cpus = typeof availableParallelism === 'function' ? availableParallelism() : 2;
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
  const fromCwd = join(process.cwd(), 'lib', WORKER_FILENAME);
  if (existsSync(fromCwd)) return fromCwd;
  throw new Error(`Could not locate ${WORKER_FILENAME}`);
}

type WorkerErrorPayload =
  | {isApkgError: true; code: ApkgErrorCode; message: string; recovery: string}
  | {isApkgError: false; message: string};

type WorkerMessage =
  | {type: 'workDir'; id: number; workDir: string}
  | {type: 'result'; id: number; ok: true; data: unknown}
  | {type: 'result'; id: number; ok: false; error: WorkerErrorPayload};

export type AnkiWorkerRunOptions = {
  timeoutMs?: number;
  timeoutError?: () => Error;
  signal?: AbortSignal;
  queuedBytes?: number;
};

type PendingJob = {
  id: number;
  payload: Record<string, unknown>;
  transferList?: readonly Transferable[];
  queuedBytes: number;
  timeoutMs?: number;
  timeoutError?: () => Error;
  signal?: AbortSignal;
  onAbort: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
  entry: WorkerEntry | null;
  settled: boolean;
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
  maxQueueSize?: number;
  maxQueuedBytes?: number;
};

export class AnkiWorkerPool {
  private readonly maxWorkers: number;
  private readonly idleTimeoutMs: number;
  private readonly workerScriptPath: string | null;
  private readonly maxQueueSize: number;
  private readonly maxQueuedBytes: number;
  private readonly workers = new Set<WorkerEntry>();
  private readonly queue: PendingJob[] = [];
  private queuedBytes = 0;
  private nextJobId = 1;

  constructor(options: AnkiWorkerPoolOptions = {}) {
    this.maxWorkers = Math.max(1, Math.floor(options.maxWorkers ?? defaultMaxWorkers()));
    this.idleTimeoutMs = Math.max(10, Math.floor(options.idleTimeoutMs ?? DEFAULT_IDLE_TIMEOUT_MS));
    this.workerScriptPath = options.workerScriptPath ?? null;
    this.maxQueueSize = Math.max(0, Math.floor(options.maxQueueSize ?? DEFAULT_MAX_QUEUE_SIZE));
    this.maxQueuedBytes = Math.max(0, Math.floor(options.maxQueuedBytes ?? DEFAULT_MAX_QUEUED_BYTES));
  }

  canEnqueue(jobBytes = 0): boolean {
    if (this.hasAvailableWorker()) return true;
    const bytes = Math.max(0, Math.floor(jobBytes));
    if (this.queue.length >= this.maxQueueSize) return false;
    if (bytes > 0 && this.queuedBytes + bytes > this.maxQueuedBytes) return false;
    return true;
  }

  assertCanEnqueue(jobBytes = 0): void {
    if (!this.canEnqueue(jobBytes)) {
      throw createQueueFullError();
    }
  }

  run<T>(
    payload: Record<string, unknown>,
    transferList?: readonly Transferable[],
    options?: AnkiWorkerRunOptions,
  ): Promise<T> {
    const signal = options?.signal;
    if (signal?.aborted) {
      return Promise.reject(toAbortError(signal));
    }

    const jobBytes =
      options?.queuedBytes !== undefined
        ? Math.max(0, Math.floor(options.queuedBytes))
        : estimateTransferBytes(transferList);

    if (!this.canEnqueue(jobBytes)) {
      return Promise.reject(createQueueFullError());
    }

    return new Promise<T>((resolve, reject) => {
      const job: PendingJob = {
        id: this.nextJobId++,
        payload,
        transferList,
        queuedBytes: jobBytes,
        timeoutMs: options?.timeoutMs,
        timeoutError: options?.timeoutError,
        signal,
        onAbort: null,
        timer: null,
        entry: null,
        settled: false,
        workDir: null,
        resolve: resolve as (value: unknown) => void,
        reject,
      };

      if (job.timeoutMs !== undefined && Number.isFinite(job.timeoutMs)) {
        job.timer = setTimeout(() => {
          void this.handleJobTimeout(job);
        }, Math.max(1, job.timeoutMs));
      }

      if (signal) {
        const onAbort = () => {
          void this.handleJobAbort(job);
        };
        job.onAbort = onAbort;
        signal.addEventListener('abort', onAbort, {once: true});
      }

      this.queue.push(job);
      this.queuedBytes += job.queuedBytes;
      this.drainQueue();
    });
  }

  stats(): {
    activeWorkers: number;
    busyWorkers: number;
    queuedJobs: number;
    queuedBytes: number;
    maxWorkers: number;
    maxQueueSize: number;
    maxQueuedBytes: number;
  } {
    let busyWorkers = 0;
    for (const entry of this.workers) {
      if (entry.busy) busyWorkers++;
    }
    return {
      activeWorkers: this.workers.size,
      busyWorkers,
      queuedJobs: this.queue.length,
      queuedBytes: this.queuedBytes,
      maxWorkers: this.maxWorkers,
      maxQueueSize: this.maxQueueSize,
      maxQueuedBytes: this.maxQueuedBytes,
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
      const activeJob = entry.activeJob;
      entry.activeJob = null;
      entry.busy = false;
      if (activeJob) {
        activeJob.entry = null;
        if (!activeJob.settled) {
          activeJob.settled = true;
          this.cleanupJob(activeJob);
          activeJob.reject(new Error('Anki worker pool shut down before job completed.'));
        }
      }
      terminations.push(entry.worker.terminate());
    }
    this.workers.clear();
    while (this.queue.length > 0) {
      const job = this.queue.shift()!;
      if (!job.settled) {
        job.settled = true;
        this.cleanupJob(job);
        job.reject(new Error('Anki worker pool shut down before job started.'));
      }
    }
    this.queuedBytes = 0;
    await Promise.allSettled(terminations);
  }

  private hasAvailableWorker(): boolean {
    for (const entry of this.workers) {
      if (!entry.busy && !entry.closing) {
        return true;
      }
    }
    return this.workers.size < this.maxWorkers;
  }

  private cleanupJob(job: PendingJob): void {
    if (job.timer) {
      clearTimeout(job.timer);
      job.timer = null;
    }
    if (job.signal && job.onAbort) {
      job.signal.removeEventListener('abort', job.onAbort);
      job.onAbort = null;
    }
    job.payload = {};
    job.transferList = undefined;
  }

  private removeQueuedJob(job: PendingJob): boolean {
    const idx = this.queue.indexOf(job);
    if (idx === -1) return false;
    this.queue.splice(idx, 1);
    this.queuedBytes = Math.max(0, this.queuedBytes - job.queuedBytes);
    return true;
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
      this.queuedBytes = Math.max(0, this.queuedBytes - job.queuedBytes);
      if (job.settled) continue;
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

    worker.on('message', (msg: WorkerMessage) => {
      if (entry.closing) return;
      if (msg.type === 'workDir') {
        if (entry.activeJob && entry.activeJob.id === msg.id) {
          entry.activeJob.workDir = msg.workDir;
        }
        return;
      }
      if (msg.type === 'result') {
        const job = entry.activeJob;
        if (!job || job.id !== msg.id || job.settled) return;
        job.settled = true;
        job.entry = null;
        this.cleanupJob(job);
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
          job.reject(new ApkgError(msg.error.code, msg.error.message, msg.error.recovery));
        } else {
          job.reject(new Error(msg.error.message));
        }
      }
    });

    worker.on('error', (err: Error) => {
      void this.handleWorkerCrash(entry, err);
    });

    worker.on('exit', (code: number) => {
      if (entry.closing) return;
      void this.handleWorkerCrash(entry, new Error(`Anki worker exited unexpectedly with code ${code}`));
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
    job.entry = entry;
    entry.worker.ref();

    try {
      entry.worker.postMessage({id: job.id, ...job.payload}, job.transferList);
      job.payload = {};
      job.transferList = undefined;
    } catch (err) {
      job.settled = true;
      job.entry = null;
      this.cleanupJob(job);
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

  private async cancelJob(job: PendingJob, reason: Error): Promise<void> {
    if (job.settled) return;
    job.settled = true;
    const entry = job.entry;
    job.entry = null;
    this.cleanupJob(job);

    if (!entry) {
      this.removeQueuedJob(job);
      job.reject(reason);
      return;
    }

    if (entry.closing || entry.activeJob !== job) {
      job.reject(reason);
      return;
    }

    entry.closing = true;
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    this.workers.delete(entry);
    entry.activeJob = null;
    entry.busy = false;

    // Spawn a replacement worker for any queued jobs while terminating the cancelled worker.
    this.drainQueue();

    await entry.worker.terminate().catch(() => {});
    if (job.workDir) {
      await rm(job.workDir, {recursive: true, force: true}).catch(() => {});
    }
    job.reject(reason);
  }

  private async handleJobTimeout(job: PendingJob): Promise<void> {
    const err = job.timeoutError ? job.timeoutError() : new Error('Anki worker job timed out.');
    await this.cancelJob(job, err);
  }

  private async handleJobAbort(job: PendingJob): Promise<void> {
    const err = job.signal ? toAbortError(job.signal) : new Error('The Anki operation was aborted.');
    await this.cancelJob(job, err);
  }

  private async handleWorkerCrash(entry: WorkerEntry, err: Error): Promise<void> {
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
    if (job) {
      job.entry = null;
      this.cleanupJob(job);
    }

    // Spawn a replacement worker immediately for any queued jobs.
    this.drainQueue();

    if (job && !job.settled) {
      job.settled = true;
      if (job.workDir) {
        await rm(job.workDir, {recursive: true, force: true}).catch(() => {});
      }
      job.reject(err);
    }
  }
}

export function createAnkiWorkerPool(options?: AnkiWorkerPoolOptions): AnkiWorkerPool {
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
      'INVALID_ZIP',
      'The uploaded .apkg file is empty.',
      'Choose a non-empty .apkg or .tsv file exported from Anki.',
    );
  }
  if (buffer.length > MAX_APKG_BYTES) {
    throw new ApkgError(
      'FILE_TOO_LARGE',
      'This .apkg file exceeds the 10 MB limit.',
      'Export a single deck without media, or export notes as a .tsv text file (up to 1 MB).',
    );
  }

  if (options.signal?.aborted) {
    throw toAbortError(options.signal);
  }

  const pool = getDefaultPool();
  // Reject overflow before allocating a copy ArrayBuffer.
  pool.assertCanEnqueue(buffer.byteLength);

  // Copy into a dedicated unpooled ArrayBuffer so transferring never detaches the caller's Buffer or Node's slab pool.
  const copy = new Uint8Array(buffer.byteLength);
  copy.set(buffer);

  const timeoutMs = options.timeoutMs ?? (options.isolate ? DEFAULT_PARSE_TIMEOUT_MS : undefined);
  const runOptions: AnkiWorkerRunOptions = {
    signal: options.signal,
    queuedBytes: buffer.byteLength,
    ...(timeoutMs !== undefined
      ? {
          timeoutMs,
          timeoutError: () =>
            new ApkgError(
              'INVALID_DATABASE',
              'Parsing this .apkg database took too long and was stopped.',
              'Export a smaller deck from Anki or export notes as a .tsv text file.',
            ),
        }
      : {}),
  };

  return await pool.run<ParsedApkgDeck>(
    {op: 'parse', buffer: copy.buffer, maxRows},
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
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const parts: Buffer[] = [];
  let totalBytes = 0;
  for (let i = 0; i < concepts.length; i += CONCEPT_CHUNK_SIZE) {
    if (signal?.aborted) {
      throw toAbortError(signal);
    }
    const end = Math.min(i + CONCEPT_CHUNK_SIZE, concepts.length);
    const sliceJson = JSON.stringify(concepts.slice(i, end));
    const isFirst = i === 0;
    const isLast = end === concepts.length;
    const fragment =
      (isFirst ? '[' : ',') +
      sliceJson.slice(1, -1) +
      (isLast ? ']' : '');
    const chunkBuf = Buffer.from(fragment, 'utf8');
    parts.push(chunkBuf);
    totalBytes += chunkBuf.byteLength;
    if (!isLast) {
      await yieldToEventLoop();
    }
  }
  if (signal?.aborted) {
    throw toAbortError(signal);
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
  options: BuildApkgOptions = {},
): Promise<Buffer> {
  if (options.signal?.aborted) {
    throw toAbortError(options.signal);
  }

  const safeConcepts = Array.isArray(concepts) ? concepts : [];
  const safeOptions = {
    deckName: options.deckName,
    subdecks: options.subdecks,
    preserveSchedule: options.preserveSchedule,
    nowMs: options.nowMs,
  };
  const timeoutMs = options.timeoutMs ?? DEFAULT_BUILD_TIMEOUT_MS;
  const runOptions: AnkiWorkerRunOptions = {
    timeoutMs,
    timeoutError: () =>
      new ApkgError(
        'INVALID_DATABASE',
        'Building this .apkg archive took too long and was stopped.',
        'Try again in a moment or export notes as a .tsv text file.',
      ),
    signal: options.signal,
  };

  const pool = getDefaultPool();
  pool.assertCanEnqueue(0);

  let ab: ArrayBuffer;
  if (safeConcepts.length > CONCEPT_CHUNK_SIZE) {
    const conceptsJsonBuffer = await encodeLargeConceptsToArrayBuffer(safeConcepts, options.signal);
    ab = await pool.run<ArrayBuffer>(
      {
        op: 'build',
        conceptsJsonBuffer,
        options: safeOptions,
      },
      [conceptsJsonBuffer],
      {...runOptions, queuedBytes: conceptsJsonBuffer.byteLength},
    );
  } else {
    ab = await pool.run<ArrayBuffer>(
      {
        op: 'build',
        concepts: safeConcepts,
        options: safeOptions,
      },
      undefined,
      runOptions,
    );
  }
  return Buffer.from(ab);
}
