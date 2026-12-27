"use server";
import {
  endSession,
  errorCode,
  guestUpgradeOtpRequest,
  guestUpgradeOtpVerify,
  guestUpgradeResolveConflict,
  otpRequest,
  otpVerify,
  review,
} from "../lib/session";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export type SignInState = {
  step: "email" | "code";
  email?: string;
  message?: string;
  tone?: "ok" | "error";
};
export type GuestUpgradeState = {
  step: "email" | "code" | "conflict" | "done";
  email?: string;
  conflictToken?: string;
  canMerge?: boolean;
  clearStorage?: boolean;
  sentAt?: number;
  message?: string;
  tone?: "ok" | "error";
};
const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function nextSentAt(prev?: number) {
  return Math.max(Date.now(), (prev ?? 0) + 1);
}
export async function signIn(
  state: SignInState,
  form: FormData,
): Promise<SignInState> {
  const step = state.step === "code" ? "code" : "email";
  if (form.get("different") === "1") return { step: "email" };
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (email.length > 254 || !emailValid.test(email))
    return {
      step: "email",
      tone: "error",
      message: "Enter your invited email address.",
    };
  if (step === "email") {
    // Generic response avoids exposing invite membership or mail delivery.
    try {
      await otpRequest(email);
    } catch {
      /* Do not expose provider internals. */
    }
    return {
      step: "code",
      email,
      tone: "ok",
      message: "If this address is invited, a code will arrive shortly.",
    };
  }
  const token = String(form.get("token") ?? "").trim();
  if (!/^\d{6,10}$/.test(token))
    return {
      step,
      email,
      tone: "error",
      message: "Enter the 6 to 10 digit numeric code from your email.",
    };
  let ok = false;
  try {
    ok = await otpVerify(email, token);
  } catch {
    /* Show only the generic failure below. */
  }
  if (!ok)
    return {
      step,
      email,
      tone: "error",
      message:
        "That code is invalid or expired. Try again or request a new code.",
    };
  redirect("/");
}
export async function upgradeGuestEmail(
  state: GuestUpgradeState,
  form: FormData,
): Promise<GuestUpgradeState> {
  if (form.get("different") === "1") return { step: "email" };
  const redirectTo = form.get("redirectTo") === "/" ? "/" : null;
  const step =
    state.step === "code" || state.step === "conflict" ? state.step : "email";
  const email = String(form.get("email") ?? state.email ?? "")
    .trim()
    .toLowerCase();
  if (
    email.length > 254 ||
    !emailValid.test(email) ||
    email.endsWith("@guest.recall.invalid")
  ) {
    return {
      step: "email",
      tone: "error",
      message: "Enter a valid email address.",
    };
  }
  if (step === "email") {
    // Generic response avoids leaking whether an email is already registered or rate-limited.
    try {
      await guestUpgradeOtpRequest(email);
    } catch {
      /* Do not expose mail or provider internals. */
    }
    return {
      step: "code",
      email,
      tone: "ok",
      sentAt: nextSentAt(state.sentAt),
      message:
        "If this email can receive a code, a 6-digit code will arrive shortly.",
    };
  }
  if (step === "code") {
    if (form.get("resend") === "1") {
      // Generic response avoids leaking whether an email is already registered or rate-limited.
      try {
        await guestUpgradeOtpRequest(email);
      } catch {
        /* Do not expose mail or provider internals. */
      }
      return {
        step: "code",
        email,
        tone: "ok",
        sentAt: nextSentAt(state.sentAt),
        message:
          "If this email can receive a code, a new 6-digit code will arrive shortly.",
      };
    }
    const token = String(form.get("token") ?? "").trim();
    if (!/^\d{6}$/.test(token)) {
      return {
        step: "code",
        email,
        sentAt: state.sentAt,
        tone: "error",
        message: "Enter the 6-digit code from your email.",
      };
    }
    let result: Awaited<ReturnType<typeof guestUpgradeOtpVerify>> = {
      status: "invalid",
    };
    try {
      result = await guestUpgradeOtpVerify(email, token);
    } catch {
      /* Show only generic failure. */
    }
    if (result.status === "invalid") {
      return {
        step: "code",
        email,
        sentAt: state.sentAt,
        tone: "error",
        message:
          "That code is invalid or expired. Try again or request a new code.",
      };
    }
    if (result.status === "conflict") {
      return {
        step: "conflict",
        email: result.email,
        conflictToken: result.conflictToken,
        canMerge: result.canMerge,
        message: `An account already exists for ${result.email}.`,
      };
    }
    revalidatePath("/settings");
    revalidatePath("/");
    if (redirectTo) redirect(redirectTo);
    return {
      step: "done",
      email: result.email,
      clearStorage: false,
      tone: "ok",
      message: `Progress saved to ${result.email}. You can now sign in on any device.`,
    };
  }
  const rawMode = form.get("mode");
  const mode =
    rawMode === "merge" ? "merge" : rawMode === "switch" ? "switch" : null;
  const conflictToken = String(
    form.get("conflictToken") ?? state.conflictToken ?? "",
  );
  if (!mode || !conflictToken) {
    return {
      step: "email",
      tone: "error",
      message: "Your verification expired. Request a new code and try again.",
    };
  }
  let resolved: Awaited<ReturnType<typeof guestUpgradeResolveConflict>> = {
    ok: false,
    message: "Could not complete account switch. Try again.",
  };
  try {
    resolved = await guestUpgradeResolveConflict(conflictToken, email, mode);
  } catch {
    /* Generic fallback above. */
  }
  if (!resolved.ok) {
    return { step: "email", tone: "error", message: resolved.message };
  }
  revalidatePath("/settings");
  revalidatePath("/");
  if (redirectTo) redirect(redirectTo);
  return {
    step: "done",
    email,
    clearStorage: true,
    tone: "ok",
    message:
      mode === "merge"
        ? `Guest progress merged into ${email}.`
        : `Switched to ${email}.`,
  };
}
export async function signOut() {
  await endSession();
  redirect("/");
}
export async function submitReview(input: {
  versionId: string;
  decision: "approve" | "reject";
  rationale: string;
  checklist: boolean[];
  seconds: number;
}) {
  if (
    !input ||
    !/^([a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i.test(
      input.versionId,
    ) ||
    !["approve", "reject"].includes(input.decision) ||
    typeof input.rationale !== "string" ||
    !input.rationale.trim() ||
    input.rationale.length > 4000 ||
    !Array.isArray(input.checklist) ||
    input.checklist.length !== 3 ||
    input.checklist.some((v) => typeof v !== "boolean") ||
    !Number.isInteger(input.seconds) ||
    input.seconds < 0 ||
    input.seconds > 14400
  )
    return { ok: false, message: "Check the review details and try again." };
  if (input.decision === "approve" && !input.checklist.every(Boolean))
    return {
      ok: false,
      message: "Complete every checklist item before approving.",
    };
  try {
    if (!(await review(input)))
      return {
        ok: false,
        message: "Your session ended. Reload and sign in again.",
      };
  } catch (error) {
    const code = errorCode(error);
    return {
      ok: false,
      message:
        code === "42501"
          ? "Your account does not have verified reviewer access."
          : code === "55000" || code === "23505"
            ? "This version is no longer accepting your review. Refresh the queue."
            : "The review could not be saved. Try again.",
    };
  }
  revalidatePath("/review");
  return {
    ok: true,
    message:
      input.decision === "approve"
        ? "Approval recorded for this version. Nothing was published."
        : "Changes requested for this version.",
  };
}
