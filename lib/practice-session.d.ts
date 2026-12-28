import type {Confidence} from '../components/ui';

export type PracticeShortcutAction =
  | {type: 'advance'}
  | {type: 'check'}
  | {type: 'select_option'; index: number}
  | {type: 'eliminate_option'; index: number}
  | {type: 'set_confidence'; confidence: Confidence};

export function getSubmitButtonLabel(state: {
  selectedCount: number;
  askConfidence: boolean;
  confidence: Confidence | null;
  checkLabel?: string;
}): string;

export function resolvePracticeShortcut(input: {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  isTextField?: boolean;
  isToolFocused?: boolean;
  isModalOpen?: boolean;
  isReadingPopoverOpen?: boolean;
  isHighlightMode?: boolean;
  isInteractive?: boolean;
  isRadio?: boolean;
  revealed: boolean;
  locked: boolean;
  optionCount: number;
  askConfidence: boolean;
  selectedCount: number;
  shortcutsEnabled?: boolean;
}): PracticeShortcutAction | null;

export function formatReviewDue(iso?: string | null, todayIso?: string | null): string | null;

export function shouldEnqueueAnswerFailure(
  result?: {ok?: boolean; networkError?: boolean; sessionExpired?: boolean; versionSkew?: boolean} | null,
): {enqueue: boolean; sessionExpired: boolean; networkError: boolean};

export function formatReconnectSyncAnnouncement(counts: {
  rightCount: number;
  wrongCount: number;
  versionChangedCount: number;
}): string | null;
export type SessionOrigin = {
  href: string;
  label: string;
};

export type SessionSecondaryAction = {
  href: string;
  label: string;
  /** When true, uses a native anchor so repeating the same URL reloads a fresh set. */
  reload?: boolean;
};

export function resolveSessionExitHref(input: {
  originHref?: string | null;
  pagedBackHref?: string | null;
  bankBackHref?: string | null;
  backHref?: string | null;
}): string | undefined;

export function resolveBankSummaryNextBatch(input: {
  nextHref?: string | null;
  startLeft?: number | null;
  answeredCount: number;
  rightCount: number;
  filter: 'unseen' | 'wrong' | 'all';
}): {left: number | null; showNextBatch: boolean; nextCount: number};
