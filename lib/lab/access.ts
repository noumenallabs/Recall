import "server-only";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";

export const cookieKey = "recall-fixture-lab";
export async function localOnly() {
  const h = await headers();
  const loopback = (v: string | null) =>
    !!v && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(v);
  const direct = h.get("host"),
    forwarded = h.get("x-forwarded-host"),
    origin = h.get("origin");
  if (
    process.env.LOCAL_PILOT_LAB !== "1" ||
    !loopback(direct) ||
    (forwarded && !loopback(forwarded)) ||
    (origin &&
      !/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(
        origin,
      ))
  )
    notFound();
}
export async function localSession() {
  const v = (await cookies()).get(cookieKey)?.value;
  return v && /^[a-f0-9]{32}$/.test(v) ? v : null;
}
