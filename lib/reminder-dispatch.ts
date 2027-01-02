import {buildReminderMessage, isReminderDue} from './reminder-schedule.mjs';

export interface ReminderCandidate {
  studentId: string;
  exam: 'neetpg' | 'inicet';
  reminder: string;
  reminderTz: string;
  reminderChannel: 'email' | 'push';
  lastRemindedOn: string | null;
  targetSitting: string | null;
  dailyMinutes: number;
  weeklySchedule?: number[] | null;
  dailySize: number;
  dailyDoneToday: number;
  dueNow: number;
  pushSubscriptions: {endpoint: string; p256dh: string; auth: string}[];
}

export interface DispatchSummary {
  checked: number;
  sent: number;
  skipped: number;
  errors: number;
}

export interface QueryableDb {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{rows: T[]}>;
}

export interface MailSender {
  sendMail(message: {from: string; to: string; subject: string; text: string}): Promise<unknown>;
}

export interface ReminderRuntimeConfig {
  authDb: string;
  reviewDb: string;
  smtp: string | null;
  localMail: boolean;
}

export interface ReminderRuntime<
  TAuthDb extends QueryableDb = QueryableDb,
  TReviewDb extends QueryableDb = QueryableDb,
  TMailer extends MailSender = MailSender,
> {
  key: string;
  authDb: TAuthDb;
  reviewDb: TReviewDb;
  mailer: TMailer | null;
}

export interface ReminderRuntimeFactories<
  TAuthDb extends QueryableDb,
  TReviewDb extends QueryableDb,
  TMailer extends MailSender,
> {
  createAuthPool(connectionString: string): TAuthDb;
  createReviewPool(connectionString: string): TReviewDb;
  createMailer(cfg: {smtp: string; localMail: boolean}): TMailer;
}

/**
 * Module-level reusable runtime cache for reminder DB pools and pooled SMTP transport.
 * Reuses pools across invocations for the same configuration without tearing them down per run.
 */
export function createReminderRuntimeCache<
  TAuthDb extends QueryableDb,
  TReviewDb extends QueryableDb,
  TMailer extends MailSender,
>(factories: ReminderRuntimeFactories<TAuthDb, TReviewDb, TMailer>) {
  let cached: ReminderRuntime<TAuthDb, TReviewDb, TMailer> | undefined;

  return {
    get(cfg: ReminderRuntimeConfig): ReminderRuntime<TAuthDb, TReviewDb, TMailer> {
      const key = `${cfg.authDb}\0${cfg.reviewDb}\0${cfg.smtp ?? ''}\0${cfg.localMail ? '1' : '0'}`;
      if (cached && cached.key === key) {
        return cached;
      }
      cached = {
        key,
        authDb: factories.createAuthPool(cfg.authDb),
        reviewDb: factories.createReviewPool(cfg.reviewDb),
        mailer: cfg.smtp ? factories.createMailer({smtp: cfg.smtp, localMail: cfg.localMail}) : null,
      };
      return cached;
    },
    reset() {
      cached = undefined;
    },
  };
}

export interface ReminderDispatchDeps {
  authDb: QueryableDb;
  reviewDb: QueryableDb;
  mailer: MailSender | null;
  from: string | null;
  origin: string;
  pushWebhookUrl?: string;
  pushWebhookToken?: string;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
}

export interface ReminderDispatchOptions {
  now?: Date;
  windowMinutes?: number;
  batchLimit?: number;
  concurrency?: number;
  pushTimeoutMs?: number;
  budgetMs?: number;
  leaseSeconds?: number;
  checkpointMarginMs?: number;
  checkpointBatchSize?: number;
}

export const MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT = 5;
export const DEFAULT_CONCURRENCY = 8;

const DEFAULT_WINDOW_MINUTES = 60;
const DEFAULT_BATCH_LIMIT = 250;
const DEFAULT_PUSH_TIMEOUT_MS = 5000;
const DEFAULT_BUDGET_MS = 8000;
const DEFAULT_LEASE_SECONDS = 300;
const DEFAULT_CHECKPOINT_MARGIN_MS = 1000;
const DEFAULT_CHECKPOINT_BATCH_SIZE = 25;

function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  if (timeoutMs <= 0) {
    return Promise.reject(new Error('Reminder delivery budget exhausted'));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Reminder delivery budget exhausted'));
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
    promise.then(
      (value) => {
        if (timer !== undefined) clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (timer !== undefined) clearTimeout(timer);
        reject(err);
      },
    );
  });
}

type DeliveryTask =
  | {
      kind: 'email';
      studentId: string;
      localDate: string;
      to: string;
      msg: ReturnType<typeof buildReminderMessage>;
    }
  | {
      kind: 'push';
      studentId: string;
      localDate: string;
      subscriptions: ReminderCandidate['pushSubscriptions'];
      msg: ReturnType<typeof buildReminderMessage>;
    };

/**
 * Core reminder dispatch pipeline:
 *  - Atomically claims window-filtered candidates with a short lease in 1 reviewDb query
 *  - Fetches all due push & email recipients in 1 batched authDb query
 *    (skipping disabled or anonymous accounts for both channels)
 *  - Delivers email & Web Push notifications with bounded concurrency,
 *    concurrent per-student push fan-out (capped at 5), budget-clipped timeouts,
 *    and a reserved checkpoint margin inside budgetMs
 *  - Persists confirmed deliveries via traps.mark_reminded_batch incrementally
 *    and on delivery deadline cutoff, releasing claim leases immediately
 */
export async function runReminderDispatch(
  deps: ReminderDispatchDeps,
  options: ReminderDispatchOptions = {},
): Promise<DispatchSummary> {
  const now = options.now ?? new Date();
  const windowMinutes = Math.max(
    1,
    Math.min(180, Math.trunc(options.windowMinutes ?? DEFAULT_WINDOW_MINUTES)),
  );
  const batchLimit = Math.max(
    1,
    Math.min(1000, Math.trunc(options.batchLimit ?? DEFAULT_BATCH_LIMIT)),
  );
  const concurrency = Math.max(
    1,
    Math.min(32, Math.trunc(options.concurrency ?? DEFAULT_CONCURRENCY)),
  );
  const pushTimeoutMs = Math.max(
    50,
    Math.trunc(options.pushTimeoutMs ?? DEFAULT_PUSH_TIMEOUT_MS),
  );
  const budgetMs = Math.max(100, Math.trunc(options.budgetMs ?? DEFAULT_BUDGET_MS));
  const leaseSeconds = Math.max(
    1,
    Math.min(3600, Math.trunc(options.leaseSeconds ?? DEFAULT_LEASE_SECONDS)),
  );
  const defaultMarginMs = Math.min(DEFAULT_CHECKPOINT_MARGIN_MS, Math.floor(budgetMs * 0.15));
  const checkpointMarginMs = Math.max(
    0,
    Math.min(Math.floor(budgetMs / 2), Math.trunc(options.checkpointMarginMs ?? defaultMarginMs)),
  );
  const deliveryBudgetMs = Math.max(1, budgetMs - checkpointMarginMs);
  const checkpointBatchSize = Math.max(
    1,
    Math.min(250, Math.trunc(options.checkpointBatchSize ?? DEFAULT_CHECKPOINT_BATCH_SIZE)),
  );
  const nowMs = deps.nowMs ?? Date.now;
  const fetchFn = deps.fetchFn ?? fetch;
  const startedAt = nowMs();
  const remainingDeliveryMs = () => deliveryBudgetMs - (nowMs() - startedAt);

  let checked = 0;
  let sent = 0;
  let skipped = 0;
  let errors = 0;

  const {rows} = await deps.reviewDb.query<{r: ReminderCandidate[]}>(
    'select traps.claim_reminder_candidates($1::timestamptz, $2::int, $3::int, $4::int) as r',
    [now.toISOString(), windowMinutes, batchLimit, leaseSeconds],
  );
  const candidates = Array.isArray(rows[0]?.r) ? rows[0].r : [];

  const pushCandidates: {
    candidate: ReminderCandidate;
    localDate: string;
    subscriptions: ReminderCandidate['pushSubscriptions'];
    msg: ReturnType<typeof buildReminderMessage>;
  }[] = [];
  const emailCandidates: {
    candidate: ReminderCandidate;
    localDate: string;
    msg: ReturnType<typeof buildReminderMessage>;
  }[] = [];

  for (const candidate of candidates) {
    checked += 1;
    const decision = isReminderDue(candidate, now, windowMinutes);
    if (!decision.due || !decision.localDate) {
      skipped += 1;
      continue;
    }

    const msg = buildReminderMessage(candidate, deps.origin);

    if (candidate.reminderChannel === 'push') {
      const boundedSubs = Array.isArray(candidate.pushSubscriptions)
        ? candidate.pushSubscriptions.slice(0, MAX_PUSH_SUBSCRIPTIONS_PER_STUDENT)
        : [];
      if (deps.pushWebhookUrl && boundedSubs.length > 0) {
        pushCandidates.push({
          candidate,
          localDate: decision.localDate,
          subscriptions: boundedSubs,
          msg,
        });
      } else {
        skipped += 1;
      }
    } else {
      if (!deps.mailer || !deps.from) {
        skipped += 1;
        continue;
      }
      emailCandidates.push({candidate, localDate: decision.localDate, msg});
    }
  }

  const pushTasks: DeliveryTask[] = [];
  const emailTasks: DeliveryTask[] = [];
  if (pushCandidates.length > 0 || emailCandidates.length > 0) {
    const studentIds = [
      ...new Set([
        ...pushCandidates.map((item) => item.candidate.studentId),
        ...emailCandidates.map((item) => item.candidate.studentId),
      ]),
    ];
    const userRows = await deps.authDb.query<{
      id: string;
      email: string;
      isAnonymous: boolean;
      emailVerified: boolean;
    }>(
      'select id, email, "isAnonymous", "emailVerified" from recall_auth."user" where id = any($1::uuid[]) and "disabledAt" is null',
      [studentIds],
    );

    const activePushIds = new Set<string>();
    const emailById = new Map<string, string>();
    for (const user of userRows.rows) {
      if (!user.isAnonymous) {
        activePushIds.add(user.id);
        if (user.emailVerified && user.email) {
          emailById.set(user.id, user.email);
        }
      }
    }

    for (const item of pushCandidates) {
      if (!activePushIds.has(item.candidate.studentId)) {
        skipped += 1;
        continue;
      }
      pushTasks.push({
        kind: 'push',
        studentId: item.candidate.studentId,
        localDate: item.localDate,
        subscriptions: item.subscriptions,
        msg: item.msg,
      });
    }

    for (const item of emailCandidates) {
      const email = emailById.get(item.candidate.studentId);
      if (!email) {
        skipped += 1;
        continue;
      }
      emailTasks.push({
        kind: 'email',
        studentId: item.candidate.studentId,
        localDate: item.localDate,
        to: email,
        msg: item.msg,
      });
    }
  }

  // Interleave email and push tasks so neither channel can starve the other under tight budgets
  const tasks: DeliveryTask[] = [];
  const maxChannelLen = Math.max(emailTasks.length, pushTasks.length);
  for (let i = 0; i < maxChannelLen; i += 1) {
    if (i < emailTasks.length) tasks.push(emailTasks[i]);
    if (i < pushTasks.length) tasks.push(pushTasks[i]);
  }

  const pendingDelivered: {studentId: string; localDate: string}[] = [];
  let flushChain: Promise<void> = Promise.resolve();
  let flushError: unknown = null;

  const flushDelivered = (): Promise<void> => {
    if (pendingDelivered.length === 0) {
      return flushChain;
    }
    const batch = pendingDelivered.splice(0, pendingDelivered.length);
    const next = flushChain.then(async () => {
      try {
        await deps.reviewDb.query(
          'select traps.mark_reminded_batch($1::uuid[], $2::date[]) as updated',
          [
            batch.map((d) => d.studentId),
            batch.map((d) => d.localDate),
          ],
        );
        sent += batch.length;
      } catch (err) {
        if (flushError === null) {
          flushError = err;
        }
      }
    });
    flushChain = next;
    return next;
  };

  const recordDelivered = (studentId: string, localDate: string) => {
    pendingDelivered.push({studentId, localDate});
    if (pendingDelivered.length >= checkpointBatchSize) {
      void flushDelivered();
    }
  };

  if (tasks.length > 0) {
    let nextIndex = 0;
    const workerCount = Math.min(concurrency, tasks.length);

    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
    const initialRemaining = remainingDeliveryMs();
    if (initialRemaining > 0) {
      deadlineTimer = setTimeout(() => {
        void flushDelivered();
      }, initialRemaining);
      if (typeof deadlineTimer.unref === 'function') {
        deadlineTimer.unref();
      }
    }

    const worker = async () => {
      while (true) {
        if (remainingDeliveryMs() <= 0) {
          return;
        }
        const idx = nextIndex;
        if (idx >= tasks.length) {
          return;
        }
        nextIndex += 1;
        const task = tasks[idx];

        if (task.kind === 'push') {
          let ok = false;
          const fanout = Math.min(concurrency, task.subscriptions.length);
          for (let offset = 0; offset < task.subscriptions.length; offset += fanout) {
            const rem = remainingDeliveryMs();
            if (rem <= 0) {
              break;
            }
            const timeoutMs = Math.max(1, Math.min(pushTimeoutMs, rem));
            const chunk = task.subscriptions.slice(offset, offset + fanout);
            const results = await Promise.allSettled(
              chunk.map((sub) =>
                fetchFn(deps.pushWebhookUrl!, {
                  method: 'POST',
                  headers: {
                    'content-type': 'application/json',
                    ...(deps.pushWebhookToken
                      ? {authorization: `Bearer ${deps.pushWebhookToken}`}
                      : {}),
                  },
                  body: JSON.stringify({
                    subscription: sub,
                    payload: {title: task.msg.title, body: task.msg.body, url: task.msg.url},
                  }),
                  signal: AbortSignal.timeout(timeoutMs),
                }),
              ),
            );
            for (const result of results) {
              if (result.status === 'fulfilled') {
                if (result.value.ok) ok = true;
              } else {
                errors += 1;
              }
            }
          }
          if (ok) {
            recordDelivered(task.studentId, task.localDate);
          }
        } else {
          const rem = remainingDeliveryMs();
          if (rem <= 0) {
            skipped += 1;
            return;
          }
          try {
            await raceWithTimeout(
              deps.mailer!.sendMail({
                from: deps.from!,
                to: task.to,
                subject: task.msg.subject,
                text: task.msg.text,
              }),
              rem,
            );
            recordDelivered(task.studentId, task.localDate);
          } catch {
            errors += 1;
          }
        }
      }
    };

    try {
      await Promise.all(Array.from({length: workerCount}, () => worker()));
    } finally {
      if (deadlineTimer !== undefined) {
        clearTimeout(deadlineTimer);
      }
    }

    if (nextIndex < tasks.length) {
      skipped += tasks.length - nextIndex;
    }
  }

  await flushDelivered();
  if (flushError !== null) {
    throw flushError;
  }

  return {checked, sent, skipped, errors};
}
