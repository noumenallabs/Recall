import { answerAction, answerBatchAction } from "../../app/student-actions";
import { markDataChanged } from "../../lib/data-freshness";
import type {
  FlushBatchSenderOutcome,
  OfflineAction,
} from "../../lib/offline-queue";
import type { OfflineAnswerPayload } from "./usePracticeSession";

function succeeded(result: unknown): boolean {
  return !(
    result &&
    typeof result === "object" &&
    "ok" in result &&
    result.ok === false
  );
}

export type ReplayAnswerResult =
  | Awaited<ReturnType<typeof answerAction>>
  | {
      ok: false;
      message: string;
      transportError: true;
      sessionExpired?: false;
      versionChanged?: false;
    };

/** Single-attempt answer replay for offline queue flushing: no 800ms retry sleep, classifies transport errors. */
export async function replayAnswerAction(
  input: Parameters<typeof answerAction>[0],
): Promise<ReplayAnswerResult> {
  try {
    const result = await answerAction(input);
    if (succeeded(result)) markDataChanged();
    return result;
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (/server action/i.test(text)) {
      return {
        ok: false,
        message:
          "Recall was updated. Reload the page to continue; your answers so far are saved.",
        transportError: true,
      };
    }
    return {
      ok: false,
      message: "Could not reach Recall. Check your connection and try again.",
      transportError: true,
    };
  }
}

export type ReplayAnswersBatchResult =
  | Awaited<ReturnType<typeof answerBatchAction>>
  | {
      ok: false;
      message: string;
      transportError: true;
      sessionExpired?: false;
      versionChanged?: false;
    };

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
    const text = error instanceof Error ? error.message : "";
    if (/server action/i.test(text)) {
      return {
        ok: false,
        message:
          "Recall was updated. Reload the page to continue; your answers so far are saved.",
        transportError: true,
      };
    }
    return {
      ok: false,
      message: "Could not reach Recall. Check your connection and try again.",
      transportError: true,
    };
  }
}

/** Batch sender for `flushOfflineQueueBatch`: replays queued answers and returns the receipt summary for each. */
export async function replayQueuedAnswers(
  entries: OfflineAction[],
): Promise<FlushBatchSenderOutcome> {
  const payloads = entries.map(
    (entry) => (entry.payload ?? entry) as OfflineAnswerPayload,
  );
  const r = await replayAnswersBatchAction({
    answers: payloads.map((p) => ({
      itemId: p.itemId,
      versionId: p.versionId,
      selectedIndices: p.selectedIndices,
      confidence: p.confidence,
      mode: p.mode,
      requestKey: p.requestKey,
      elapsedMs: p.elapsedMs ?? null,
    })),
  });
  if (!r.ok) {
    return {
      ok: false,
      sessionExpired: Boolean("sessionExpired" in r && r.sessionExpired),
      transportError: Boolean("transportError" in r && r.transportError),
    };
  }
  return r.data.map((result, i) => {
    const p = payloads[i];
    if (!result.ok || !p) return result;
    return {
      ok: true,
      summary: {
        itemId: p.itemId,
        title: p.title || "Question",
        correct: Boolean(result.correct),
        confidence: p.confidence,
        dueOn: result.dueOn ?? null,
      },
    };
  });
}
