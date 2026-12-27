/**
 * Public provenance for a publicly hosted build. Deliberately excludes
 * environment names, configuration, migration data and account details.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const raw = process.env.RECALL_BUILD_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA;
  const commit = raw && /^[0-9a-f]{40}$/i.test(raw) ? raw.toLowerCase() : null;
  return Response.json(
    { commit },
    { headers: { "Cache-Control": "no-store" } },
  );
}
