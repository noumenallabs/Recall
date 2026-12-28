import {myRole, overview} from '../../../../../lib/traps';
import {ApkgError, buildApkgBuffer} from '../../../../../lib/anki-apkg';
import {buildAnkiTsv} from '../../../../../lib/calibration';

export const dynamic = 'force-dynamic';

export async function GET(request?: Request) {
  if ((await myRole().catch(() => undefined)) !== 'student') {
    return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
  }
  const format = request
    ? (new URL(request.url).searchParams.get('format') || 'apkg').toLowerCase()
    : 'apkg';
  if (format !== 'apkg' && format !== 'tsv') {
    return new Response('Unsupported format', {status: 400, headers: {'cache-control': 'no-store'}});
  }
  const data = await overview();
  if (!data) {
    return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
  }

  const cardCount = String(data.concepts.length);
  if (format === 'tsv') {
    const tsv = buildAnkiTsv(data.concepts);
    return new Response(tsv, {
      headers: {
        'content-type': 'text/tab-separated-values; charset=utf-8',
        'content-disposition': 'attachment; filename="recall-traps-anki.tsv"',
        'x-recall-card-count': cardCount,
        'cache-control': 'no-store',
      },
    });
  }

  let apkg: Buffer;
  try {
    apkg = await buildApkgBuffer(data.concepts, {deckName: 'Recall Traps', signal: request?.signal});
  } catch (err) {
    if (err instanceof ApkgError && err.code === 'QUEUE_FULL') {
      return Response.json(
        {error: err.message, recovery: err.recovery, code: err.code},
        {status: 503, headers: {'cache-control': 'no-store', 'retry-after': '5'}},
      );
    }
    if (request?.signal?.aborted) {
      return new Response(null, {status: 499, headers: {'cache-control': 'no-store'}});
    }
    throw err;
  }
  return new Response(new Uint8Array(apkg), {
    headers: {
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment; filename="recall-traps.apkg"',
      'x-recall-card-count': cardCount,
      'cache-control': 'no-store',
    },
  });
}
