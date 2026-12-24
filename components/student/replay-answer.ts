import {answerAction, answerBatchAction} from '../../app/student-actions';
import {markDataChanged} from '../../lib/data-freshness';

function succeeded(result: unknown): boolean {
  return !(result && typeof result === 'object' && 'ok' in result && result.ok === false);
}

export type ReplayAnswerResult =
  | Awaited<ReturnType<typeof answerAction>>
  | {ok: false; message: string; transportError: true; sessionExpired?: false; versionChanged?: false};

/** Single-attempt answer replay for offline queue flushing: no 800ms retry sleep, classifies transport errors. */
export async function replayAnswerAction(
  input: Parameters<typeof answerAction>[0],
): Promise<ReplayAnswerResult> {
  try {
    const result = await answerAction(input);
    if (succeeded(result)) markDataChanged();
    return result;
  } catch (error) {
    const text = error instanceof Error ? error.message : '';
    if (/server action/i.test(text)) {
      return {
        ok: false,
        message: 'Recall was updated. Reload the page to continue; your answers so far are saved.',
        transportError: true,
      };
    }
    return {
      ok: false,
      message: 'Could not reach Recall. Check your connection and try again.',
      transportError: true,
    };
  }
}

export type ReplayAnswersBatchResult =
  | Awaited<ReturnType<typeof answerBatchAction>>
  | {ok: false; message: string; transportError: true; sessionExpired?: false; versionChanged?: false};

/** Single-attempt batched answer replay for offline queue flushing: no retry sleep, classifies transport errors. */
export async function replayAnswersBatchAction(
  input: Parameters<typeof answerBatchAction>[0],
): Promise<ReplayAnswersBatchResult> {
  try {
    const result = await answerBatchAction(input);
    if (result.ok && result.data.some((item) => item.ok)) {
      markDataChanged();
    }
    return result;
  } catch (error) {
    const text = error instanceof Error ? error.message : '';
    if (/server action/i.test(text)) {
      return {
        ok: false,
        message: 'Recall was updated. Reload the page to continue; your answers so far are saved.',
        transportError: true,
      };
    }
    return {
      ok: false,
      message: 'Could not reach Recall. Check your connection and try again.',
      transportError: true,
    };
  }
}
