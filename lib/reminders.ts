import "server-only";
import { Pool } from "pg";
import { createTransport } from "nodemailer";
import { authConfig } from "./session";
import {
  createReminderRuntimeCache,
  runReminderDispatch,
  type DispatchSummary,
  type ReminderCandidate,
  type ReminderDispatchOptions,
} from "./reminder-dispatch";

export type { DispatchSummary, ReminderCandidate };

const runtimeCache = createReminderRuntimeCache({
  createAuthPool: (connectionString) => new Pool({ connectionString, max: 4 }),
  createReviewPool: (connectionString) =>
    new Pool({ connectionString, max: 4 }),
  createMailer: ({ smtp, localMail }) => {
    const endpoint = new URL(smtp);
    const secure = endpoint.protocol === "smtps:";
    return createTransport({
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      host: endpoint.hostname,
      port: Number(endpoint.port || (secure ? 465 : 587)),
      secure,
      auth: endpoint.username
        ? {
            user: decodeURIComponent(endpoint.username),
            pass: decodeURIComponent(endpoint.password),
          }
        : undefined,
      requireTLS: !secure && !localMail,
      tls: { rejectUnauthorized: true },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
  },
});

/**
 * Scheduled server dispatcher for study-time reminders (email via SMTP or Web Push).
 * Enforces at most one reminder per student per local calendar day and suppresses
 * reminders once the student has completed their daily goal or has no due reviews.
 */
export async function dispatchDueReminders(
  options: ReminderDispatchOptions = {},
): Promise<DispatchSummary> {
  const cfg = authConfig();
  if (!cfg) {
    return { checked: 0, sent: 0, skipped: 0, errors: 0 };
  }

  const runtime = runtimeCache.get({
    authDb: cfg.authDb,
    reviewDb: cfg.reviewDb,
    smtp: cfg.smtp,
    localMail: cfg.localMail,
  });

  return runReminderDispatch(
    {
      authDb: runtime.authDb,
      reviewDb: runtime.reviewDb,
      mailer: runtime.mailer,
      from: cfg.from,
      origin: cfg.origin,
      pushWebhookUrl: process.env.RECALL_PUSH_WEBHOOK_URL,
      pushWebhookToken: process.env.RECALL_PUSH_WEBHOOK_TOKEN,
    },
    options,
  );
}
