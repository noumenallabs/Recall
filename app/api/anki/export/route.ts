import {myRole} from '../../../../lib/traps';
import {ApkgError, buildApkgBuffer} from '../../../../lib/anki-apkg';
import type {ApkgExportConcept} from '../../../../lib/anki-apkg';

export const dynamic = 'force-dynamic';

const MAX_EXPORT_CONCEPTS = 500;

async function isAuthorized(): Promise<boolean> {
  if (process.env.LOCAL_KIT === '1') return true;
  return (await myRole().catch(() => undefined)) === 'student';
}

export async function POST(request: Request) {
  if (!(await isAuthorized())) {
    return new Response('Unauthorized', {status: 401, headers: {'Cache-Control': 'no-store'}});
  }

  const body = (await request.json().catch(() => null)) as {concepts?: unknown; deckName?: unknown} | null;
  if (!body || !Array.isArray(body.concepts) || body.concepts.length === 0) {
    return Response.json(
      {error: 'No traps available to export.'},
      {status: 400, headers: {'Cache-Control': 'no-store'}},
    );
  }

  const concepts: ApkgExportConcept[] = [];
  for (const item of body.concepts.slice(0, MAX_EXPORT_CONCEPTS)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.title !== 'string' || !raw.title.trim()) continue;
    concepts.push({
      conceptId: typeof raw.conceptId === 'string' ? raw.conceptId : undefined,
      title: raw.title.slice(0, 200),
      subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : 'General',
      timesLogged: typeof raw.timesLogged === 'number' ? raw.timesLogged : 1,
      sureCorrect: typeof raw.sureCorrect === 'number' ? raw.sureCorrect : 0,
      clearedAt: typeof raw.clearedAt === 'string' ? raw.clearedAt : null,
      rationale: typeof raw.rationale === 'string' ? raw.rationale.slice(0, 500) : null,
    });
  }

  if (concepts.length === 0) {
    return Response.json(
      {error: 'No valid traps available to export.'},
      {status: 400, headers: {'Cache-Control': 'no-store'}},
    );
  }

  const deckName = typeof body.deckName === 'string' && body.deckName.trim() ? body.deckName.trim().slice(0, 80) : 'Recall Traps';
  let apkg: Buffer;
  try {
    apkg = await buildApkgBuffer(concepts, {deckName, signal: request.signal});
  } catch (err) {
    if (err instanceof ApkgError && err.code === 'QUEUE_FULL') {
      return Response.json(
        {error: err.message, recovery: err.recovery, code: err.code},
        {status: 503, headers: {'Cache-Control': 'no-store', 'Retry-After': '5'}},
      );
    }
    if (request.signal.aborted) {
      return new Response(null, {status: 499, headers: {'Cache-Control': 'no-store'}});
    }
    throw err;
  }

  return new Response(new Uint8Array(apkg), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="recall-traps.apkg"',
      'Cache-Control': 'no-store',
    },
  });
}
