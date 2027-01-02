// Pure helpers for unified practice session shortcuts, submit button labels, and due-date formatting.

/**
 * Progressive primary button label before grading.
 * @param {{selectedCount: number; askConfidence: boolean; confidence: string | null; checkLabel?: string}} state
 * @returns {string}
 */
export function getSubmitButtonLabel({
  selectedCount,
  askConfidence,
  confidence,
  checkLabel = 'Check answer',
}) {
  if (selectedCount <= 0) return 'Choose an answer';
  if (askConfidence && confidence === null) return 'Select confidence';
  return checkLabel;
}

const SHIFTED_DIGITS = '!@#$%^&*(';

function resolveDigitIndex(key, code, allowShiftedSymbol) {
  if (/^[1-9]$/.test(key)) return Number(key) - 1;
  if (allowShiftedSymbol) {
    const codeMatch = /^Digit([1-9])$/.exec(code ?? '');
    if (codeMatch) return Number(codeMatch[1]) - 1;
    const symIdx = SHIFTED_DIGITS.indexOf(key);
    if (symIdx >= 0) return symIdx;
  }
  return null;
}

/**
 * Resolves a keydown event into a practice session action without relying on DOM container classes.
 * @param {{
 *   key: string;
 *   code?: string;
 *   metaKey?: boolean;
 *   ctrlKey?: boolean;
 *   altKey?: boolean;
 *   shiftKey?: boolean;
 *   defaultPrevented?: boolean;
 *   isTextField?: boolean;
 *   isToolFocused?: boolean;
 *   isModalOpen?: boolean;
 *   isReadingPopoverOpen?: boolean;
 *   isHighlightMode?: boolean;
 *   isInteractive?: boolean;
 *   isRadio?: boolean;
 *   revealed: boolean;
 *   locked: boolean;
 *   optionCount: number;
 *   askConfidence: boolean;
 *   selectedCount: number;
 *   shortcutsEnabled?: boolean;
 * }} input
 * @returns {{type: 'advance'} | {type: 'check'} | {type: 'select_option'; index: number} | {type: 'eliminate_option'; index: number} | {type: 'set_confidence'; confidence: 'sure' | 'unsure' | 'guess'} | null}
 */
export function resolvePracticeShortcut(input) {
  if (input.defaultPrevented || input.metaKey || input.ctrlKey || input.altKey) return null;
  if (
    input.isTextField ||
    input.isToolFocused ||
    input.isModalOpen ||
    input.isReadingPopoverOpen ||
    input.isHighlightMode
  ) {
    return null;
  }

  if (input.key === 'Enter') {
    if (!input.isRadio && input.isInteractive) return null;
    return input.revealed ? {type: 'advance'} : {type: 'check'};
  }

  if (input.shortcutsEnabled === false || input.revealed || input.locked) return null;

  const lower = input.key.toLowerCase();
  const shift = Boolean(input.shiftKey);

  if (shift) {
    const digitIdx = resolveDigitIndex(input.key, input.code, true);
    if (digitIdx !== null) {
      return digitIdx < input.optionCount ? {type: 'eliminate_option', index: digitIdx} : null;
    }
    if (lower >= 'a' && lower <= 'h') {
      const index = lower.charCodeAt(0) - 97;
      return index < input.optionCount ? {type: 'eliminate_option', index} : null;
    }
    return null;
  }

  if (/^[1-9]$/.test(input.key)) {
    const index = Number(input.key) - 1;
    if (index < input.optionCount) return {type: 'select_option', index};
    return null;
  }

  if (lower >= 'a' && lower <= 'h') {
    const index = lower.charCodeAt(0) - 97;
    if (index < input.optionCount) return {type: 'select_option', index};
  }

  if (input.askConfidence && input.selectedCount > 0 && (lower === 's' || lower === 'u' || lower === 'g')) {
    const confidence = lower === 's' ? 'sure' : lower === 'u' ? 'unsure' : 'guess';
    return {type: 'set_confidence', confidence};
  }

  return null;
}

/**
 * Formats an ISO due date for the sticky footer ("tomorrow" when 1 day after todayIso, otherwise "15 Dec").
 * @param {string | null | undefined} iso
 * @param {string | null | undefined} [todayIso]
 * @returns {string | null}
 */
export function formatReviewDue(iso, todayIso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const datePart = iso.slice(0, 10);
  const due = new Date(`${datePart}T00:00:00Z`);
  if (Number.isNaN(due.getTime())) return null;
  if (todayIso && /^\d{4}-\d{2}-\d{2}/.test(todayIso)) {
    const today = new Date(`${todayIso.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(today.getTime())) {
      const diffDays = Math.round((due.getTime() - today.getTime()) / 86_400_000);
      if (diffDays === 1) return 'tomorrow';
    }
  }
  return due.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
}

/**
 * Decides whether a failed answer submission should be queued locally for later replay.
 * Only transport failures (`networkError`) and expired sessions (`sessionExpired`) are
 * enqueued; server-action version skew, validation errors, and rate limits are not.
 * @param {{ok?: boolean; networkError?: boolean; sessionExpired?: boolean; versionSkew?: boolean} | null | undefined} result
 * @returns {{enqueue: boolean; sessionExpired: boolean; networkError: boolean}}
 */
export function shouldEnqueueAnswerFailure(result) {
  if (!result || result.ok !== false || result.versionSkew) {
    return {enqueue: false, sessionExpired: false, networkError: false};
  }
  const sessionExpired = Boolean(result.sessionExpired);
  const networkError = Boolean(result.networkError);
  return {enqueue: sessionExpired || networkError, sessionExpired, networkError};
}

/**
 * Formats a concise status announcement for queued offline answers synced on reconnect.
 * Returns `null` when nothing was graded or flagged as version-changed.
 * @param {{rightCount: number; wrongCount: number; versionChangedCount: number}} counts
 * @returns {string | null}
 */
export function formatReconnectSyncAnnouncement({rightCount, wrongCount, versionChangedCount}) {
  const right = Math.max(0, rightCount);
  const wrong = Math.max(0, wrongCount);
  const gradedCount = right + wrong;
  const updatedCount = Math.max(0, versionChangedCount);
  const parts = [];
  if (gradedCount > 0) {
    parts.push(
      `Synced ${gradedCount} queued ${gradedCount === 1 ? 'answer' : 'answers'}: ${right} right, ${wrong} wrong.`,
    );
  }
  if (updatedCount > 0) {
    parts.push(
      `${updatedCount} ${updatedCount === 1 ? 'question was updated' : 'questions were updated'} while you were offline.`,
    );
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * Resolves the exit route for a practice session header or summary close button.
 * Falls back to `undefined` (which FocusHeader defaults to `/`) only when no origin exists.
 * @param {{
 *   originHref?: string | null;
 *   pagedBackHref?: string | null;
 *   bankBackHref?: string | null;
 *   backHref?: string | null;
 * }} input
 * @returns {string | undefined}
 */
export function resolveSessionExitHref({originHref, pagedBackHref, bankBackHref, backHref}) {
  for (const candidate of [originHref, pagedBackHref, bankBackHref, backHref]) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) return candidate;
  }
  return undefined;
}

/**
 * Computes remaining bank count and whether BankSummary may render a "Next N questions" link.
 * Requires both an explicit `nextHref` and a positive numeric remaining count (never Infinity).
 * @param {{
 *   nextHref?: string | null;
 *   startLeft?: number | null;
 *   answeredCount: number;
 *   rightCount: number;
 *   filter: 'unseen' | 'wrong' | 'all';
 * }} input
 * @returns {{left: number | null; showNextBatch: boolean; nextCount: number}}
 */
export function resolveBankSummaryNextBatch({nextHref, startLeft, answeredCount, rightCount, filter}) {
  const hasStartLeft = typeof startLeft === 'number' && Number.isFinite(startLeft);
  const left = hasStartLeft
    ? Math.max(0, startLeft - (filter === 'wrong' ? rightCount : answeredCount))
    : null;
  const hasNextHref = typeof nextHref === 'string' && nextHref.trim().length > 0;
  const showNextBatch = Boolean(hasNextHref && left !== null && left > 0);
  const nextCount = showNextBatch && left !== null ? Math.min(20, left) : 0;
  return {left, showNextBatch, nextCount};
}

/**
 * Shared bury/suspend defer handler for practice flows.
 * Releases `sending.current` and `actionBusy` before awaiting `onSuccess` so async
 * advancement callbacks (e.g. StudyFlow `next`) and synchronous advancement callbacks
 * (e.g. QuizFlow `advanceStep`) share identical lock semantics, and always resets both in `finally`.
 * @param {{
 *   kind: 'bury' | 'suspend';
 *   itemId: string;
 *   mode: string;
 *   act: {
 *     buryItemAction: (itemId: string, mode: any) => Promise<{ok: true} | {ok: false; message: string}>;
 *     suspendItemAction: (itemId: string, mode: any) => Promise<{ok: true} | {ok: false; message: string}>;
 *   };
 *   sending: {current: boolean};
 *   actionBusy: 'undo' | 'bury' | 'suspend' | null;
 *   setActionBusy: (busy: 'undo' | 'bury' | 'suspend' | null) => void;
 *   setError: (error: string | null) => void;
 *   announcePolite: (message: string) => void;
 *   onSuccess: (meta: {
 *     action: 'bury' | 'suspend';
 *     bannerKind: 'skipped' | 'paused';
 *     message: string;
 *     banner: {kind: 'skipped' | 'paused'; message: string; canUndo: true; showPausedLink?: true};
 *   }) => Promise<void> | void;
 * }} opts
 * @returns {Promise<boolean>}
 */
export async function deferPracticeItem({
  kind,
  itemId,
  mode,
  act,
  sending,
  actionBusy,
  setActionBusy,
  setError,
  announcePolite,
  onSuccess,
}) {
  if (sending.current || actionBusy) return false;
  sending.current = true;
  setActionBusy(kind);
  setError(null);
  try {
    const r =
      kind === 'bury'
        ? await act.buryItemAction(itemId, mode)
        : await act.suspendItemAction(itemId, mode);
    if (!r.ok) {
      setError(r.message);
      return false;
    }
    const isBury = kind === 'bury';
    const message = isBury
      ? 'Skipped until tomorrow.'
      : 'Card paused. It will stay out of practice until you resume it.';
    const bannerKind = isBury ? 'skipped' : 'paused';
    const banner = isBury
      ? {kind: /** @type {const} */ ('skipped'), message, canUndo: /** @type {const} */ (true)}
      : {
          kind: /** @type {const} */ ('paused'),
          message,
          canUndo: /** @type {const} */ (true),
          showPausedLink: /** @type {const} */ (true),
        };
    announcePolite(message);
    sending.current = false;
    setActionBusy(null);
    await onSuccess({action: kind, bannerKind, message, banner});
    return true;
  } finally {
    sending.current = false;
    setActionBusy(null);
  }
}

/**
 * Returns true when a note draft differs (trimmed) from the saved note for that card.
 * @param {string | null | undefined} draftText
 * @param {string | null | undefined} savedNote
 * @returns {boolean}
 */
export function hasUnsavedNoteDraft(draftText, savedNote) {
  return draftText !== null && draftText !== undefined && draftText.trim() !== (savedNote ?? '').trim();
}

/**
 * Returns true when a report draft entry has non-empty fields and (if expectedVersionId is provided) matches versionId.
 * @param {{versionId: string; draft: {kind: string; note: string}} | null | undefined} entry
 * @param {string | null | undefined} [expectedVersionId]
 * @returns {boolean}
 */
export function hasUnsavedReportDraft(entry, expectedVersionId) {
  if (!entry || !entry.draft) return false;
  if (expectedVersionId !== undefined && entry.versionId !== expectedVersionId) return false;
  return Boolean(entry.draft.kind || entry.draft.note.trim());
}

/**
 * Collects unique itemIds across the session that currently hold an unsaved note or report draft.
 * @param {{
 *   noteDraftsByItemId: Record<string, string | undefined>;
 *   reportDraftsByItemId: Record<string, {versionId: string; draft: {kind: string; note: string}} | undefined>;
 *   notesByItemId: Record<string, string | null | undefined>;
 * }} state
 * @returns {string[]}
 */
export function getUnsavedDraftItemIds({noteDraftsByItemId, reportDraftsByItemId, notesByItemId}) {
  const dirty = new Set();
  for (const [id, text] of Object.entries(noteDraftsByItemId)) {
    if (hasUnsavedNoteDraft(text, notesByItemId[id])) {
      dirty.add(id);
    }
  }
  for (const [id, entry] of Object.entries(reportDraftsByItemId)) {
    if (hasUnsavedReportDraft(entry)) {
      dirty.add(id);
    }
  }
  return Array.from(dirty);
}

/**
 * Determines whether a practice action should be paused by the unsaved-draft guard.
 * - `'session'` scope guards whenever any card in the session has an unsaved draft.
 * - `'card'` scope guards only when the active card has an unsaved draft.
 * @param {{
 *   scope: 'card' | 'session';
 *   hasActiveDraft: boolean;
 *   unsavedDraftItemIds: ReadonlyArray<string>;
 * }} input
 * @returns {boolean}
 */
export function shouldGuardPracticeAction({scope, hasActiveDraft, unsavedDraftItemIds}) {
  if (scope === 'session') return unsavedDraftItemIds.length > 0;
  return hasActiveDraft;
}

