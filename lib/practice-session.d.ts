import type {Confidence} from '../components/ui';

export type PracticeShortcutAction =
  | {type: 'advance'}
  | {type: 'check'}
  | {type: 'select_option'; index: number}
  | {type: 'set_confidence'; confidence: Confidence};

export function getSubmitButtonLabel(state: {
  selectedCount: number;
  askConfidence: boolean;
  confidence: Confidence | null;
  checkLabel?: string;
}): string;

export function resolvePracticeShortcut(input: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  defaultPrevented?: boolean;
  isTextField?: boolean;
  isToolFocused?: boolean;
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
