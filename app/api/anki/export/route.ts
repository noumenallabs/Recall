import {myRole} from '../../../../lib/traps';
import {ApkgError, buildApkgBuffer} from '../../../../lib/anki-apkg';
import type {ApkgExportConcept} from '../../../../lib/anki-apkg';
import {MAX_ANKI_EXPORT_CARDS} from '../../../../lib/anki-export';

export const dynamic = 'force-dynamic';

const MAX_EXPORT_CONCEPTS = MAX_ANKI_EXPORT_CARDS;

async function isAuthorized(): Promise<boolean> {
  if (process.env.LOCAL_KIT === '1') return true;
  return (await myRole().catch(() => undefined)) === 'student';
}

export async function POST(request: Request) {
  if (!(await isAuthorized())) {
    return new Response('Unauthorized', {status: 401, headers: {'Cache-Control': 'no-store'}});
  }

  const body = (await request.json().catch(() => null)) as {
    items?: unknown;
    concepts?: unknown;
    deckName?: unknown;
    subdecks?: unknown;
    preserveSchedule?: unknown;
  } | null;
  const rawList = Array.isArray(body?.items)
    ? body.items
    : Array.isArray(body?.concepts)
      ? body.concepts
      : null;
  if (!rawList || rawList.length === 0) {
    return Response.json(
      {error: 'No cards available to export.'},
      {status: 400, headers: {'Cache-Control': 'no-store'}},
    );
  }

  const concepts: ApkgExportConcept[] = [];
  for (const item of rawList.slice(0, MAX_EXPORT_CONCEPTS)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.title !== 'string' || !raw.title.trim()) continue;
    const kind = raw.kind === 'question' ? 'question' : raw.kind === 'concept' ? 'concept' : undefined;
    const sources = Array.isArray(raw.sources)
      ? raw.sources.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 10)
      : undefined;
    const bookmarkTags = Array.isArray(raw.bookmarkTags)
      ? raw.bookmarkTags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 20)
      : undefined;
    concepts.push({
      kind,
      conceptId: typeof raw.conceptId === 'string' ? raw.conceptId.slice(0, 120) : undefined,
      itemId: typeof raw.itemId === 'string' ? raw.itemId.slice(0, 120) : undefined,
      title: raw.title.slice(0, 200),
      subject: typeof raw.subject === 'string' ? raw.subject.slice(0, 80) : 'General',
      timesLogged: typeof raw.timesLogged === 'number' ? raw.timesLogged : 1,
      sureCorrect: typeof raw.sureCorrect === 'number' ? raw.sureCorrect : 0,
      clearedAt: typeof raw.clearedAt === 'string' ? raw.clearedAt : null,
      rationale: typeof raw.rationale === 'string' ? raw.rationale.slice(0, 500) : null,
      stem: typeof raw.stem === 'string' ? raw.stem.slice(0, 1000) : null,
      correctAnswer: typeof raw.correctAnswer === 'string' ? raw.correctAnswer.slice(0, 400) : null,
      explanation: typeof raw.explanation === 'string' ? raw.explanation.slice(0, 1000) : null,
      personalNote: typeof raw.personalNote === 'string' ? raw.personalNote.slice(0, 600) : null,
      intervalDays: typeof raw.intervalDays === 'number' && Number.isFinite(raw.intervalDays) ? raw.intervalDays : null,
      dueOn: typeof raw.dueOn === 'string' ? raw.dueOn.slice(0, 32) : null,
      reps: typeof raw.reps === 'number' && Number.isFinite(raw.reps) ? raw.reps : null,
      lapses: typeof raw.lapses === 'number' && Number.isFinite(raw.lapses) ? raw.lapses : null,
      lastAt: typeof raw.lastAt === 'string' ? raw.lastAt.slice(0, 40) : null,
      sources,
      bookmarkTags,
    });
  }

  if (concepts.length === 0) {
    return Response.json(
      {error: 'No valid cards available to export.'},
      {status: 400, headers: {'Cache-Control': 'no-store'}},
    );
  }

  const deckName = typeof body?.deckName === 'string' && body.deckName.trim() ? body.deckName.trim().slice(0, 80) : 'Recall Traps';
  const subdecks = body?.subdecks !== false;
  const preserveSchedule = body?.preserveSchedule !== false;
  let apkg: Buffer;
  try {
    apkg = await buildApkgBuffer(concepts, {deckName, subdecks, preserveSchedule, signal: request.signal});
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
      'X-Recall-Card-Count': String(concepts.length),
      'Cache-Control': 'no-store',
    },
  });
}
