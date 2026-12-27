import { buildReminderMessage, isReminderDue } from "./reminder-schedule.mjs";

export interface ReminderCandidate {
  studentId: string;
  exam: "neetpg" | "inicet";
  reminder: string;
  reminderTz: string;
  reminderChannel: "email" | "push";
  lastRemindedOn: string | null;
  targetSitting: string | null;
  dailyMinutes: number;
  dailySize: number;
  dailyDoneToday: number;
  dueNow: number;
  pushSubscriptions: { endpoint: string; p256dh: string; auth: string }[];
}

export interface DispatchSummary {
  checked: number;
  sent: number;
  skipped: number;
  errors: number;
}

export interface QueryableDb {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[] }>;
}

export interface MailSender {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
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
  createMailer(cfg: { smtp: string; localMail: boolean }): TMailer;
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
    get(
      cfg: ReminderRuntimeConfig,
    ): ReminderRuntime<TAuthDb, TReviewDb, TMailer> {
      const key = `${cfg.authDb}\0${cfg.reviewDb}\0${cfg.smtp ?? ""}\0${cfg.localMail ? "1" : "0"}`;
      if (cached && cached.key === key) {
        return cached;
      }
      cached = {
        key,
        authDb: factories.createAuthPool(cfg.authDb),
        reviewDb: factories.createReviewPool(cfg.reviewDb),
        mailer: cfg.smtp
          ? factories.createMailer({ smtp: cfg.smtp, localMail: cfg.localMail })
          : null,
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
}

const DEFAULT_WINDOW_MINUTES = 60;
const DEFAULT_BATCH_LIMIT = 250;
const DEFAULT_CONCURRENCY = 8;
const DEFAULT_PUSH_TIMEOUT_MS = 5000;
const DEFAULT_BUDGET_MS = 8000;

type DeliveryTask =
  | {
      kind: "email";
      studentId: string;
      localDate: string;
      to: string;
      msg: ReturnType<typeof buildReminderMessage>;
    }
  | {
      kind: "push";
      studentId: string;
      localDate: string;
      subscriptions: ReminderCandidate["pushSubscriptions"];
      msg: ReturnType<typeof buildReminderMessage>;
    };

/**
 * Core reminder dispatch pipeline:
 *  - Fetches window-filtered candidates in 1 reviewDb query
 *  - Fetches all due email recipients in 1 batched authDb query
 *  - Delivers email & Web Push notifications with bounded concurrency,
 *    explicit AbortSignal.timeout per push request, and a soft execution budget guard
 *  - Marks all successful deliveries in 1 batched reviewDb update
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
  const budgetMs = Math.max(
    100,
    Math.trunc(options.budgetMs ?? DEFAULT_BUDGET_MS),
  );
  const nowMs = deps.nowMs ?? Date.now;
  const fetchFn = deps.fetchFn ?? fetch;
  const startedAt = nowMs();

  let checked = 0;
  let sent = 0;
  let skipped = 0;
  let errors = 0;

  const { rows } = await deps.reviewDb.query<{ r: ReminderCandidate[] }>(
    "select traps.reminder_candidates($1::timestamptz, $2::int, $3::int) as r",
    [now.toISOString(), windowMinutes, batchLimit],
  );
  const candidates = Array.isArray(rows[0]?.r) ? rows[0].r : [];

  const pushTasks: DeliveryTask[] = [];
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

    if (candidate.reminderChannel === "push") {
      if (deps.pushWebhookUrl && candidate.pushSubscriptions.length > 0) {
        pushTasks.push({
          kind: "push",
          studentId: candidate.studentId,
          localDate: decision.localDate,
          subscriptions: candidate.pushSubscriptions,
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
      emailCandidates.push({ candidate, localDate: decision.localDate, msg });
    }
  }

  const emailTasks: DeliveryTask[] = [];
  if (emailCandidates.length > 0) {
    const studentIds = [
      ...new Set(emailCandidates.map((item) => item.candidate.studentId)),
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

    const emailById = new Map<string, string>();
    for (const user of userRows.rows) {
      if (!user.isAnonymous && user.emailVerified && user.email) {
        emailById.set(user.id, user.email);
      }
    }

    for (const item of emailCandidates) {
      const email = emailById.get(item.candidate.studentId);
      if (!email) {
        skipped += 1;
        continue;
      }
      emailTasks.push({
        kind: "email",
        studentId: item.candidate.studentId,
        localDate: item.localDate,
        to: email,
        msg: item.msg,
      });
    }
  }

  const tasks: DeliveryTask[] = [...pushTasks, ...emailTasks];
  const delivered: { studentId: string; localDate: string }[] = [];

  if (tasks.length > 0) {
    let nextIndex = 0;
    const workerCount = Math.min(concurrency, tasks.length);

    const worker = async () => {
      while (true) {
        if (nowMs() - startedAt >= budgetMs) {
          return;
        }
        const idx = nextIndex;
        if (idx >= tasks.length) {
          return;
        }
        nextIndex += 1;
        const task = tasks[idx];

        if (task.kind === "push") {
          let ok = false;
          await Promise.all(
            task.subscriptions.map(async (sub) => {
              try {
                const res = await fetchFn(deps.pushWebhookUrl!, {
                  method: "POST",
                  headers: {
                    "content-type": "application/json",
                    ...(deps.pushWebhookToken
                      ? { authorization: `Bearer ${deps.pushWebhookToken}` }
                      : {}),
                  },
                  body: JSON.stringify({
                    subscription: sub,
                    payload: {
                      title: task.msg.title,
                      body: task.msg.body,
                      url: task.msg.url,
                    },
                  }),
                  signal: AbortSignal.timeout(pushTimeoutMs),
                });
                if (res.ok) ok = true;
              } catch {
                errors += 1;
              }
            }),
          );
          if (ok) {
            delivered.push({
              studentId: task.studentId,
              localDate: task.localDate,
            });
          }
        } else {
          try {
            await deps.mailer!.sendMail({
              from: deps.from!,
              to: task.to,
              subject: task.msg.subject,
              text: task.msg.text,
            });
            delivered.push({
              studentId: task.studentId,
              localDate: task.localDate,
            });
          } catch {
            errors += 1;
          }
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (nextIndex < tasks.length) {
      skipped += tasks.length - nextIndex;
    }
  }

  if (delivered.length > 0) {
    await deps.reviewDb.query(
      "select traps.mark_reminded_batch($1::uuid[], $2::date[]) as updated",
      [delivered.map((d) => d.studentId), delivered.map((d) => d.localDate)],
    );
    sent += delivered.length;
  }

  return { checked, sent, skipped, errors };
}
