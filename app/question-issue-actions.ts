"use server";

import { asVerifiedPipelined, errorCode } from "../lib/session";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const kinds = ["answer_key", "wording", "media", "explanation"];

export async function reportQuestionIssue(input: {
  itemId: string;
  versionId: string;
  kind: string;
  note?: string | null;
}) {
  if (
    !input ||
    typeof input.itemId !== "string" ||
    typeof input.versionId !== "string" ||
    !uuid.test(input.itemId) ||
    !uuid.test(input.versionId) ||
    !kinds.includes(input.kind)
  ) {
    return { ok: false, message: "Choose a report category." } as const;
  }
  const note =
    typeof input.note === "string" && input.note.trim()
      ? input.note.trim().slice(0, 500)
      : null;
  try {
    const r = await asVerifiedPipelined<{ saved?: boolean }>(
      "select traps.report_question_issue($1::uuid,$2::uuid,$3,$4) as saved",
      [input.itemId, input.versionId, input.kind, note],
    );
    if (r?.rows[0]?.saved === true) return { ok: true } as const;
    return {
      ok: false,
      message: "Your session ended. Reopen Recall and try again.",
    } as const;
  } catch (error) {
    return {
      ok: false,
      message:
        errorCode(error) === "55000"
          ? "Only questions you checked in this session profile can be reported."
          : "The report could not be sent. Try again.",
    } as const;
  }
}
