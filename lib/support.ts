export const DEFAULT_SUPPORT_EMAIL = 'support@noumenallabs.com';

export const APP_BUILD_VERSION =
  process.env.NEXT_PUBLIC_APP_VERSION?.trim() ||
  process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.trim()?.slice(0, 7) ||
  '0.1.0';

export const MAX_BUG_DESCRIPTION_LENGTH = 1000;
export const MAX_BUG_DIGEST_LENGTH = 64;

export const BUG_REPORT_CATEGORIES = [
  {value: 'sync_offline', label: 'Offline sync'},
  {value: 'account_access', label: 'Sign-in & account'},
  {value: 'ui_bug', label: 'App or display bug'},
  {value: 'other', label: 'Other'},
] as const;

export type BugReportCategory = (typeof BUG_REPORT_CATEGORIES)[number]['value'];

export const BUG_REPORT_CATEGORY_LABEL: Record<BugReportCategory, string> = {
  sync_offline: 'Offline sync',
  account_access: 'Sign-in & account',
  ui_bug: 'App or display bug',
  other: 'Other',
};

export type BugReportContext = {
  route?: string;
  examMode?: 'neetpg' | 'inicet';
  appVersion?: string;
  online?: boolean;
  digest?: string;
};

export type SupportFaqItem = {
  id: string;
  question: string;
  answer: string;
  keywords: readonly string[];
};

export const SUPPORT_FAQ_ITEMS: readonly SupportFaqItem[] = [
  {
    id: 'offline-sync',
    question: 'Offline answers waiting to sync',
    answer:
      'Answers recorded while offline are stored securely on your device so your study session is never interrupted. Open Recall once you are back online to flush pending answers and refresh Today’s paper.',
    keywords: ['offline', 'sync', 'pending', 'cache', 'internet', 'network', 'daily paper'],
  },
  {
    id: 'guest-progress',
    question: 'How guest progress is saved',
    answer:
      'Guest progress is tied to your current browser session on this device. Clearing cookies or switching devices can cut off access. To keep your history across devices, link an email address in Settings under Account.',
    keywords: ['guest', 'browser', 'progress', 'lost', 'email', 'backup', 'device', 'cookies'],
  },
  {
    id: 'signin-code',
    question: 'Didn’t receive a 6-digit sign-in code',
    answer:
      'Check your spam or promotions folder for an email from Recall, and wait up to 60 seconds before requesting a new code. Make sure your email address is spelled correctly and matches your invited account.',
    keywords: ['sign in', 'login', 'otp', '6-digit', 'code', 'email', 'spam', 'invite', 'access'],
  },
  {
    id: 'wrong-question-key',
    question: 'Reporting a wrong question key',
    answer:
      'After checking an answer on any question, tap Report to flag the answer key, wording, image, or explanation for that question. You can follow its review status in Settings under Your reports.',
    keywords: ['question', 'answer key', 'errata', 'wording', 'flag', 'report', 'explanation', 'wrong'],
  },
];

export function filterSupportFaq(query: string): readonly SupportFaqItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return SUPPORT_FAQ_ITEMS;
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return SUPPORT_FAQ_ITEMS.filter((item) => {
    const haystack = `${item.question} ${item.answer} ${item.keywords.join(' ')}`.toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

export function parseBugReportCategory(input: unknown): BugReportCategory | null {
  if (typeof input !== 'string') return null;
  return BUG_REPORT_CATEGORIES.some((option) => option.value === input)
    ? (input as BugReportCategory)
    : null;
}

export function sanitizeBugRoute(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const cleanRoute = input.trim().split(/[?#]/)[0].slice(0, 120);
  return /^\/[a-zA-Z0-9/_-]*$/.test(cleanRoute) ? cleanRoute : null;
}

export function sanitizeBugDigest(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_BUG_DIGEST_LENGTH) return null;
  return /^[a-zA-Z0-9._-]+$/.test(trimmed) ? trimmed : null;
}

export function sanitizeBugContext(input: {
  route?: unknown;
  examMode?: unknown;
  appVersion?: unknown;
  online?: unknown;
  digest?: unknown;
}): BugReportContext {
  const ctx: BugReportContext = {};

  const cleanRoute = sanitizeBugRoute(input.route);
  if (cleanRoute) {
    ctx.route = cleanRoute;
  }

  if (input.examMode === 'neetpg' || input.examMode === 'inicet') {
    ctx.examMode = input.examMode;
  }

  if (typeof input.appVersion === 'string') {
    const cleanVersion = input.appVersion.trim().slice(0, 40);
    if (/^[a-zA-Z0-9._-]+$/.test(cleanVersion)) {
      ctx.appVersion = cleanVersion;
    }
  }

  if (typeof input.online === 'boolean') {
    ctx.online = input.online;
  }

  const cleanDigest = sanitizeBugDigest(input.digest);
  if (cleanDigest) {
    ctx.digest = cleanDigest;
  }

  return ctx;
}

export type BuildSupportHrefOptions = {
  digest?: string | null;
  subject?: string;
  body?: string;
};

/**
 * Builds a fallback support contact URL from NEXT_PUBLIC_SUPPORT_URL or NEXT_PUBLIC_SUPPORT_EMAIL.
 * Accepts either a legacy error digest string or an options object.
 */
export function buildSupportHref(input: string | null | BuildSupportHrefOptions = null): string {
  const opts: BuildSupportHrefOptions =
    typeof input === 'string' || input === null ? {digest: input} : input;
  const digest = opts.digest ?? null;
  const subject = opts.subject ?? (digest ? `Recall error (${digest})` : 'Recall support request');
  const body =
    opts.body ??
    (digest ? `Error reference: ${digest}\n\nWhat happened:\n` : 'What happened:\n');

  const configuredUrl = process.env.NEXT_PUBLIC_SUPPORT_URL?.trim();
  if (configuredUrl && /^(https?:\/\/|mailto:|\/)/i.test(configuredUrl)) {
    if (configuredUrl.startsWith('mailto:')) {
      const sep = configuredUrl.includes('?') ? '&' : '?';
      return `${configuredUrl}${sep}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }
    return configuredUrl;
  }

  const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || DEFAULT_SUPPORT_EMAIL;
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
