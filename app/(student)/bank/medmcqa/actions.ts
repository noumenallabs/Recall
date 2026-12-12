'use server';

import {checkSourceQuestion, sourceRevision, sourceUuid, type SourceResult} from '../../../../lib/source-bank';

type Result = {result: SourceResult; selected: number} | {message: string};

export async function gradeSourceQuestion(revision: string, id: string, _previous: Result | null, form: FormData): Promise<Result> {
  const value = form.get('option');
  if (!sourceRevision.test(revision) || !sourceUuid.test(id)
      || typeof value !== 'string' || !/^[0-3]$/.test(value)) return {message: 'Select a valid answer.'};
  try {
    const selected = Number(value);
    const result = await checkSourceQuestion(revision, id, selected);
    if (result) return {result, selected};
    return {message: 'This question or choice is unavailable. Reopen the question to try again.'};
  } catch {
    return {message: 'Could not check this answer. Try again.'};
  }
}
