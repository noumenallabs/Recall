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

export type DeferActionKind = 'bury' | 'suspend';

export type DeferActionMeta = {
  action: DeferActionKind;
  bannerKind: 'skipped' | 'paused';
  message: string;
  banner: {
    kind: 'skipped' | 'paused';
    message: string;
    canUndo: true;
    showPausedLink?: true;
  };
};

export function deferPracticeItem<M extends string>(opts: {
  kind: DeferActionKind;
  itemId: string;
  mode: M;
  act: {
    buryItemAction: (itemId: string, mode: M) => Promise<{ok: true} | {ok: false; message: string}>;
    suspendItemAction: (itemId: string, mode: M) => Promise<{ok: true} | {ok: false; message: string}>;
  };
  sending: {current: boolean};
  actionBusy: 'undo' | 'bury' | 'suspend' | null;
  setActionBusy: (busy: 'undo' | 'bury' | 'suspend' | null) => void;
  setError: (error: string | null) => void;
  announcePolite: (message: string) => void;
  onSuccess: (meta: DeferActionMeta) => Promise<void> | void;
}): Promise<boolean>;

export type StoredReportDraft = {
  versionId: string;
  draft: {kind: string; note: string};
};

export function hasUnsavedNoteDraft(draftText: string | null | undefined, savedNote: string | null | undefined): boolean;

export function hasUnsavedReportDraft(
  entry: StoredReportDraft | null | undefined,
  expectedVersionId?: string | null,
): boolean;

export function getUnsavedDraftItemIds(state: {
  noteDraftsByItemId: Readonly<Record<string, string | undefined>>;
  reportDraftsByItemId: Readonly<Record<string, StoredReportDraft | undefined>>;
  notesByItemId: Readonly<Record<string, string | null | undefined>>;
}): string[];

export function shouldGuardPracticeAction(input: {
  scope: 'card' | 'session';
  hasActiveDraft: boolean;
  unsavedDraftItemIds: ReadonlyArray<string>;
}): boolean;

