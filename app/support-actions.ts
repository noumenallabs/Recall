"use server";

import { revalidatePath } from "next/cache";
import { asVerifiedPipelined, errorCode } from "../lib/session";
import {
  APP_BUILD_VERSION,
  BUG_REPORT_CATEGORIES,
  MAX_BUG_DESCRIPTION_LENGTH,
  sanitizeBugContext,
} from "../lib/support";

const validCategories = new Set<string>(
  BUG_REPORT_CATEGORIES.map((c) => c.value),
);

export async function submitBugReport(input: {
  category: string;
  description: string;
  route?: string | null;
  examMode?: string | null;
  appVersion?: string | null;
  online?: boolean | null;
}) {
  if (
    !input ||
    typeof input.category !== "string" ||
    !validCategories.has(input.category)
  ) {
    return { ok: false, message: "Choose a report category." } as const;
  }

  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  if (!description) {
    return {
      ok: false,
      message: "Describe what happened before sending.",
    } as const;
  }
  if (description.length > MAX_BUG_DESCRIPTION_LENGTH) {
    return {
      ok: false,
      message: `Keep the description under ${MAX_BUG_DESCRIPTION_LENGTH.toLocaleString("en-IN")} characters.`,
    } as const;
  }

  const context = sanitizeBugContext({
    route: input.route ?? "/support",
    examMode: input.examMode,
    appVersion: input.appVersion || APP_BUILD_VERSION,
    online: typeof input.online === "boolean" ? input.online : undefined,
  });

  try {
    const r = await asVerifiedPipelined<{ id?: string }>(
      "select traps.submit_bug_report($1,$2,$3::jsonb) as id",
      [input.category, description, JSON.stringify(context)],
    );
    const id = r?.rows[0]?.id;
    if (id) {
      revalidatePath("/settings/reports");
      return { ok: true, id } as const;
    }
    return {
      ok: false,
      message: "Your session ended. Reopen Recall and try again.",
    } as const;
  } catch (error) {
    if (errorCode(error) === "55000") {
      return {
        ok: false,
        message:
          "You have sent several reports recently. Wait a little while before sending another.",
      } as const;
    }
    return {
      ok: false,
      message: "The report could not be sent. Try again.",
    } as const;
  }
}
