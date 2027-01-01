import {ankiExportItems, errorCode, flashcardDeckExport} from '../../../../../lib/traps';
import {ApkgError, buildApkgBuffer, type ApkgExportConcept} from '../../../../../lib/anki-apkg';
import {buildAnkiTsv} from '../../../../../lib/calibration';
import {
  MAX_ANKI_EXPORT_CARDS,
  parseAnkiExportSources,
  parseAnkiExportSubjects,
} from '../../../../../lib/anki-export';
import {parseSavedTagsParam} from '../../../../../lib/bookmark-tags';
import {formatApkgFilename} from '../../../../../lib/flashcards';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export async function GET(request?: Request) {
  const searchParams = request ? new URL(request.url).searchParams : new URLSearchParams();
  const deckId = searchParams.get('deckId')?.trim() || null;

  if (deckId) {
    if (!UUID_RE.test(deckId)) {
      return new Response('Invalid deck ID', {status: 400, headers: {'cache-control': 'no-store'}});
    }
    let exported;
    try {
      exported = await flashcardDeckExport(deckId);
    } catch (error) {
      if (errorCode(error) === '42501') {
        return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
      }
      throw error;
    }
    if (!exported) {
      return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
    }

    const deckName = exported.deck.name;
    const filename = formatApkgFilename(deckName);
    const items: ApkgExportConcept[] = exported.cards.map((card) => ({
      kind: 'flashcard',
      cardId: card.id,
      cardType: card.cardType,
      front: card.front,
      back: card.back,
      title: card.sourceTitle || deckName,
      subject: card.sourceSubject || deckName,
    }));

    let apkg: Buffer;
    try {
      apkg = await buildApkgBuffer(items, {deckName, signal: request?.signal});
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
        'content-disposition': `attachment; filename="${filename}"`,
        'x-recall-card-count': String(items.length),
        'cache-control': 'no-store',
      },
    });
  }

  const format = (searchParams.get('format') || 'apkg').toLowerCase();
  if (format !== 'apkg' && format !== 'tsv' && format !== 'count') {
    return new Response('Unsupported format', {status: 400, headers: {'cache-control': 'no-store'}});
  }

  const parsedSources = parseAnkiExportSources(searchParams.get('sources'));
  if (!parsedSources.ok) {
    return new Response('Unsupported source pool', {status: 400, headers: {'cache-control': 'no-store'}});
  }
  const subjects = parseAnkiExportSubjects(searchParams.get('subjects'));
  const savedTags = parseSavedTagsParam(searchParams.get('tags'));

  let items;
  try {
    items = await ankiExportItems({
      sources: parsedSources.sources,
      subjects,
      savedTags,
      limit: MAX_ANKI_EXPORT_CARDS,
    });
  } catch (error) {
    if (errorCode(error) === '42501') {
      return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
    }
    throw error;
  }
  if (!items) {
    return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
  }

  const cardCount = String(items.length);
  if (format === 'count') {
    return Response.json(
      {count: items.length},
      {
        headers: {
          'x-recall-card-count': cardCount,
          'cache-control': 'no-store',
        },
      },
    );
  }

  if (format === 'tsv') {
    const tsv = buildAnkiTsv(items);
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
    apkg = await buildApkgBuffer(items, {deckName: 'Recall Traps', signal: request?.signal});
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
