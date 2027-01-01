import 'server-only';
import {getAuthPool, getReviewPool} from './db-pools';
import {createSmtpTransport} from './smtp';
import {authConfig} from './session';
import {
  DEFAULT_CONCURRENCY,
  createReminderRuntimeCache,
  runReminderDispatch,
  type DispatchSummary,
  type ReminderCandidate,
  type ReminderDispatchOptions,
} from './reminder-dispatch';

export type {DispatchSummary, ReminderCandidate};

const runtimeCache = createReminderRuntimeCache({
  createAuthPool: (connectionString) => getAuthPool(connectionString),
  createReviewPool: (connectionString) => getReviewPool(connectionString),
  createMailer: ({smtp, localMail}) =>
    createSmtpTransport(smtp, localMail, {
      pool: true,
      maxConnections: DEFAULT_CONCURRENCY,
      maxMessages: 100,
      connectionTimeout: 1500,
      greetingTimeout: 1500,
      socketTimeout: 2500,
    }),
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
    return {checked: 0, sent: 0, skipped: 0, errors: 0};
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
