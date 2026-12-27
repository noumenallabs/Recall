import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { startGuestSession, type StartGuestResult } from "../../lib/session";
import { GUEST_RENEWAL_COOKIE } from "../../lib/offline-queue";

const computeProfileKey = (userId: string) =>
  createHash("sha256")
    .update("recall-profile:" + userId)
    .digest("hex")
    .slice(0, 24);

// Guest start as a plain form POST: the browser follows a normal 303 redirect and stores the
// session cookie itself, so it works before the page's scripts load and with JavaScript off.
export async function POST(req: NextRequest) {
  // Refuse cross-site posts (a page elsewhere must not swap a visitor's guest account).
  // Browsers send Sec-Fetch-Site; with the site's no-referrer policy, Origin is "null" even for
  // same-origin form posts, so Origin is only the fallback for clients without Sec-Fetch-Site.
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const sameSite = site
    ? site === "same-origin" || site === "none"
    : !origin || (origin !== "null" && new URL(origin).host === host);
  if (!sameSite) return new NextResponse(null, { status: 403 });
  let result: StartGuestResult = { status: false };
  try {
    result = await startGuestSession();
  } catch {
    /* falls through to the retry message */
  }
  const isSecure =
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https";
  const nextProfileKey =
    result.status !== false ? computeProfileKey(result.userId) : null;
  const shouldSignalGuestRenewal =
    result.status !== false &&
    result.status !== "member" &&
    result.renewed &&
    nextProfileKey !== null;
  const wantsJson =
    (req.headers.get("accept") ?? "").includes("application/json") ||
    req.headers.get("x-recall-renew") === "1";
  if (wantsJson) {
    if (result.status !== false) {
      const res = NextResponse.json(
        {
          ok: true,
          role: result.status === "member" ? "member" : "guest",
          profileKey: nextProfileKey,
        },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
      if (shouldSignalGuestRenewal) {
        res.cookies.set(GUEST_RENEWAL_COOKIE, nextProfileKey, {
          path: "/",
          maxAge: 120,
          sameSite: "lax",
          httpOnly: false,
          secure: isSecure,
        });
      }
      return res;
    }
    return NextResponse.json(
      { ok: false, message: "Could not renew guest session." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  // No gates: every visitor lands on Home. Setup (exam date, daily minutes) is in Settings, and
  // the baseline is an optional card on Home.
  const location = result.status !== false ? "/" : "/?guest=failed";
  const res = new NextResponse(null, {
    status: 303,
    headers: { Location: location },
  });
  if (shouldSignalGuestRenewal) {
    res.cookies.set(GUEST_RENEWAL_COOKIE, nextProfileKey, {
      path: "/",
      maxAge: 120,
      sameSite: "lax",
      httpOnly: false,
      secure: isSecure,
    });
  }
  return res;
}
