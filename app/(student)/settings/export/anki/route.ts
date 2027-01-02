import {ankiExportCount, ankiExportItems, errorCode, flashcardDeckExport} from '../../../../../lib/traps';
import {ApkgError, buildApkgBuffer, type ApkgExportConcept} from '../../../../../lib/anki-apkg';
import {buildAnkiTsv} from '../../../../../lib/calibration';
import {
  MAX_ANKI_EXPORT_CARDS,
  MAX_ANKI_MATCH_COUNT,
  capAnkiExportCount,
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
      apkg = await buildApkgBuffer(items, {deckName, subdecks: false, preserveSchedule: false, signal: request?.signal});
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

  if (format === 'count') {
    let count: number | null = null;
    try {
      count = await ankiExportCount({
        sources: parsedSources.sources,
        subjects,
        savedTags,
        limit: MAX_ANKI_MATCH_COUNT,
      });
    } catch (error) {
      const code = errorCode(error);
      if (code === '42501') {
        return new Response('Not found', {status: 404, headers: {'cache-control': 'no-store'}});
      }
      if (code !== '42883') {
        throw error;
      }
    }
    if (typeof count === 'number') {
      const summary = capAnkiExportCount(count);
      return Response.json(
        summary,
        {
          headers: {
            'x-recall-card-count': String(summary.count),
            'cache-control': 'no-store',
          },
        },
      );
    }
  }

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

  const summary = capAnkiExportCount(items.length);
  const cardCount = String(summary.count);
  if (format === 'count') {
    return Response.json(summary, {
      headers: {
        'x-recall-card-count': cardCount,
        'cache-control': 'no-store',
      },
    });
  }

  if (summary.count === 0) {
    return Response.json(
      {
        error: 'No cards match your current pool and filter selection.',
        code: 'EMPTY_EXPORT',
      },
      {
        status: 422,
        headers: {
          'x-recall-card-count': '0',
          'cache-control': 'no-store',
        },
      },
    );
  }

  const exportItems = summary.capped ? items.slice(0, MAX_ANKI_EXPORT_CARDS) : items;

  if (format === 'tsv') {
    const tsv = buildAnkiTsv(exportItems);
    return new Response(tsv, {
      headers: {
        'content-type': 'text/tab-separated-values; charset=utf-8',
        'content-disposition': 'attachment; filename="recall-traps-anki.tsv"',
        'x-recall-card-count': cardCount,
        'cache-control': 'no-store',
      },
    });
  }

  const subdecksParam = searchParams.get('subdecks')?.trim().toLowerCase();
  const preserveScheduleParam = searchParams.get('preserveSchedule')?.trim().toLowerCase();
  const subdecks = subdecksParam !== '0' && subdecksParam !== 'false';
  const preserveSchedule = preserveScheduleParam !== '0' && preserveScheduleParam !== 'false';

  let apkg: Buffer;
  try {
    apkg = await buildApkgBuffer(exportItems, {
      deckName: 'Recall Traps',
      subdecks,
      preserveSchedule,
      signal: request?.signal,
    });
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
