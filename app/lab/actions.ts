"use server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cookieKey, localOnly, localSession } from "../../lib/lab/access";
import { start, change, clear } from "../../lib/lab/store.mjs";

export async function labAction(form: FormData) {
  await localOnly();
  const store = await cookies();
  const sid = await localSession();
  const action = String(form.get("action") ?? "");
  let target = "/lab";
  try {
    if (action === "start") {
      if (form.get("consent") !== "1")
        throw new RangeError("Mark the synthetic consent checkbox.");
      if (sid)
        throw new RangeError(
          "Reset your existing local run before starting another.",
        );
      const id = randomBytes(16).toString("hex");
      start(
        id,
        String(form.get("profile") ?? ""),
        Number(form.get("minutes") ?? 0),
      );
      store.set(cookieKey, id, {
        httpOnly: true,
        path: "/lab",
        sameSite: "strict",
        maxAge: 24 * 60 * 60,
      });
    } else if (action === "reset") {
      if (sid) clear(sid);
      store.set(cookieKey, "", {
        httpOnly: true,
        path: "/lab",
        sameSite: "strict",
        maxAge: 0,
      });
    } else {
      if (!sid) throw new RangeError("Start a local run first.");
      change(sid, {
        action,
        id: String(form.get("id") ?? ""),
        choice: form.has("choice") ? Number(form.get("choice")) : -1,
        confidence: String(form.get("confidence") ?? ""),
        reason: String(form.get("reason") ?? ""),
        source: String(form.get("source") ?? ""),
        days: Number(form.get("days") ?? 0),
      });
    }
  } catch (e) {
    target =
      "/lab?message=" +
      encodeURIComponent(
        e instanceof RangeError
          ? e.message
          : "The local lab could not save that action.",
      );
  }
  redirect(target);
}
