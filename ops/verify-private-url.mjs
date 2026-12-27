const raw = process.argv[2];
try {
  if (!raw || process.argv.length !== 3)
    throw Error("Supply the exact owner-authorized private staging HTTPS URL.");
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash)
    throw Error("Use a clean HTTPS URL, no credentials or token.");
  const r = await fetch(u, {
    redirect: "manual",
    signal: AbortSignal.timeout(10000),
    headers: { Accept: "text/html" },
  });
  if (r.status === 401 || r.status === 403) {
    console.log(
      "Private edge gate denies anonymous access. Run the authenticated smoke checks separately.",
    );
  } else {
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("text/html"))
      throw Error(
        "Unexpected response; expected an anonymous login page or 401/403.",
      );
    if (!/\bno-store\b/i.test(r.headers.get("cache-control") ?? ""))
      throw Error("Private page must not be cacheable.");
    const reader = r.body.getReader();
    let html = "";
    const decoder = new TextDecoder();
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 524288) {
        await reader.cancel();
        throw Error("Anonymous response too large.");
      }
      html += decoder.decode(value, { stream: true });
    }
    html += decoder.decode();
    if (
      !html.includes("Sign in to review") ||
      html.includes("Selected review item") ||
      html.includes("Local fixture preview")
    )
      throw Error(
        "Anonymous route did not present only the real reviewer login.",
      );
    console.log(
      "Anonymous route: HTTPS login only, no-store. Hosted sign-in and permissions still need an invited reviewer to test.",
    );
  }
} catch (e) {
  console.error(
    "Anonymous staging check did not pass:",
    e instanceof TypeError ? "network or URL error" : e.message,
  );
  process.exitCode = 1;
}
