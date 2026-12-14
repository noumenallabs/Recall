'use server';

import {asVerified, errorCode} from '../lib/session';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const kinds = ['answer_key', 'wording', 'media', 'explanation'];
const statuses = ['received', 'in_review', 'fixed', 'no_change'];

export async function reportQuestionIssue(input: {itemId: string; versionId: string; kind: string; note?: string | null}) {
  if (!input || typeof input.itemId !== 'string' || typeof input.versionId !== 'string'
    || !uuid.test(input.itemId) || !uuid.test(input.versionId) || !kinds.includes(input.kind)) {
    return {ok: false, message: 'Choose a report category.'} as const;
  }
  const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim().slice(0, 500) : null;
  try {
    const saved = await asVerified(async db => {
      const {rows} = await db.query('select traps.report_question_issue($1::uuid,$2::uuid,$3,$4) as saved',
        [input.itemId, input.versionId, input.kind, note]);
      return rows[0]?.saved === true;
    });
    if (saved) return {ok: true} as const;
    return {ok: false, message: 'Your session ended. Reopen Recall and try again.'} as const;
  } catch (error) {
    return {ok: false, message: errorCode(error) === '55000'
      ? 'Only questions you checked in this session profile can be reported.'
      : 'The report could not be sent. Try again.'} as const;
  }
}

export async function updateQuestionIssueAction(input: {
  issueId: string;
  status: string;
  resolutionNote?: string | null;
  fixedVersionId?: string | null;
  reviewerSubject?: string | null;
}) {
  if (!input || !uuid.test(input.issueId) || !statuses.includes(input.status)) {
    return {ok: false, message: 'Check the issue status.'} as const;
  }
  const fixedVersionId = input.fixedVersionId && uuid.test(input.fixedVersionId) ? input.fixedVersionId : null;
  const resolutionNote = typeof input.resolutionNote === 'string' && input.resolutionNote.trim()
    ? input.resolutionNote.trim().slice(0, 400) : null;
  const reviewerSubject = typeof input.reviewerSubject === 'string' && input.reviewerSubject.trim()
    ? input.reviewerSubject.trim().slice(0, 60) : null;
  try {
    const ok = await asVerified(async db => {
      const {rows} = await db.query(
        'select study_api.update_question_issue($1::uuid,$2,$3,$4::uuid,$5) as ok',
        [input.issueId, input.status, resolutionNote, fixedVersionId, reviewerSubject],
      );
      return rows[0]?.ok === true;
    });
    if (ok) return {ok: true} as const;
    return {ok: false, message: 'Your session ended. Sign in again.'} as const;
  } catch (error) {
    return {ok: false, message: errorCode(error) === '42501'
      ? 'Only verified reviewers can update question reports.'
      : 'Could not update the report. Try again.'} as const;
  }
}
