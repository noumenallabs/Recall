import 'server-only';
import {Pool} from 'pg';
import {createTransport} from 'nodemailer';
import {authConfig} from './session';
import {buildReminderMessage, isReminderDue} from './reminder-schedule';

export interface ReminderCandidate {
  studentId: string;
  exam: 'neetpg' | 'inicet';
  reminder: string;
  reminderTz: string;
  reminderChannel: 'email' | 'push';
  lastRemindedOn: string | null;
  targetSitting: string | null;
  dailyMinutes: number;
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

/**
 * Scheduled server dispatcher for study-time reminders (email via SMTP or Web Push).
 * Enforces at most one reminder per student per local calendar day and suppresses
 * reminders once the student has completed their daily goal or has no due reviews.
 */
export async function dispatchDueReminders(options: {
  now?: Date;
  windowMinutes?: number;
} = {}): Promise<DispatchSummary> {
  const cfg = authConfig();
  if (!cfg) {
    return {checked: 0, sent: 0, skipped: 0, errors: 0};
  }

  const now = options.now ?? new Date();
  const windowMinutes = options.windowMinutes ?? 60;
  const authDb = new Pool({connectionString: cfg.authDb, max: 2});
  const reviewDb = new Pool({connectionString: cfg.reviewDb, max: 2});

  const endpoint = cfg.smtp ? new URL(cfg.smtp) : null;
  const secure = endpoint?.protocol === 'smtps:';
  const mailer = endpoint
    ? createTransport({
        host: endpoint.hostname,
        port: Number(endpoint.port || (secure ? 465 : 587)),
        secure,
        auth: endpoint.username
          ? {user: decodeURIComponent(endpoint.username), pass: decodeURIComponent(endpoint.password)}
          : undefined,
        requireTLS: !secure && !cfg.localMail,
        tls: {rejectUnauthorized: true},
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 10000,
      })
    : null;

  let checked = 0;
  let sent = 0;
  let skipped = 0;
  let errors = 0;

  try {
    const {rows} = await reviewDb.query<{r: ReminderCandidate[]}>(
      'select traps.reminder_candidates() as r',
    );
    const candidates = Array.isArray(rows[0]?.r) ? rows[0].r : [];

    for (const candidate of candidates) {
      checked += 1;
      const decision = isReminderDue(candidate, now, windowMinutes);
      if (!decision.due || !decision.localDate) {
        skipped += 1;
        continue;
      }

      const msg = buildReminderMessage(candidate, cfg.origin);
      let delivered = false;

      if (candidate.reminderChannel === 'push') {
        const pushWebhook = process.env.RECALL_PUSH_WEBHOOK_URL;
        if (pushWebhook && candidate.pushSubscriptions.length > 0) {
          for (const sub of candidate.pushSubscriptions) {
            try {
              const res = await fetch(pushWebhook, {
                method: 'POST',
                headers: {
                  'content-type': 'application/json',
                  ...(process.env.RECALL_PUSH_WEBHOOK_TOKEN
                    ? {authorization: `Bearer ${process.env.RECALL_PUSH_WEBHOOK_TOKEN}`}
                    : {}),
                },
                body: JSON.stringify({
                  subscription: sub,
                  payload: {title: msg.title, body: msg.body, url: msg.url},
                }),
              });
              if (res.ok) delivered = true;
            } catch {
              errors += 1;
            }
          }
        } else {
          skipped += 1;
          continue;
        }
      } else {
        if (!mailer || !cfg.from) {
          skipped += 1;
          continue;
        }
        const userRow = await authDb.query<{email: string; isAnonymous: boolean; emailVerified: boolean}>(
          'select email, "isAnonymous", "emailVerified" from recall_auth."user" where id = $1 and "disabledAt" is null',
          [candidate.studentId],
        );
        const user = userRow.rows[0];
        if (!user || user.isAnonymous || !user.emailVerified || !user.email) {
          skipped += 1;
          continue;
        }
        try {
          await mailer.sendMail({
            from: cfg.from,
            to: user.email,
            subject: msg.subject,
            text: msg.text,
          });
          delivered = true;
        } catch {
          errors += 1;
        }
      }

      if (delivered) {
        await reviewDb.query('select traps.mark_reminded($1::uuid, $2::date)', [
          candidate.studentId,
          decision.localDate,
        ]);
        sent += 1;
      }
    }
  } finally {
    await Promise.allSettled([authDb.end(), reviewDb.end()]);
  }

  return {checked, sent, skipped, errors};
}
