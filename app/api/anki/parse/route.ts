import {myRole} from '../../../../lib/traps';
import {ApkgError, parseApkgBuffer} from '../../../../lib/anki-apkg';
import {MAX_APKG_BYTES, MAX_IMPORT_ROWS} from '../../../../lib/bulk-import';

export const dynamic = 'force-dynamic';

const headers = {'Cache-Control': 'private, no-store'};

async function isAuthorized(): Promise<boolean> {
  if (process.env.LOCAL_KIT === '1') return true;
  return (await myRole().catch(() => undefined)) === 'student';
}

export async function POST(request: Request) {
  if (!(await isAuthorized())) {
    return Response.json(
      {error: 'Sign in as a student to import an Anki deck.', recovery: 'Sign in and try again.'},
      {status: 401, headers},
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      {error: 'Could not read the uploaded file.', recovery: 'Select an .apkg file and try again.'},
      {status: 400, headers},
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return Response.json(
      {error: 'No .apkg file was provided.', recovery: 'Choose an .apkg file exported from Anki.'},
      {status: 400, headers},
    );
  }

  if (file.size > MAX_APKG_BYTES) {
    return Response.json(
      {
        error: 'This .apkg file exceeds the 10 MB limit.',
        recovery: 'Export a smaller deck without media, or export notes as a .tsv text file (up to 1 MB).',
      },
      {status: 413, headers},
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const parsed = await parseApkgBuffer(buffer, MAX_IMPORT_ROWS, {
      isolate: true,
      timeoutMs: 4000,
      signal: request.signal,
    });
    return Response.json(parsed, {headers});
  } catch (err) {
    if (err instanceof ApkgError) {
      if (err.code === 'QUEUE_FULL') {
        return Response.json(
          {error: err.message, recovery: err.recovery, code: err.code},
          {status: 503, headers: {...headers, 'Retry-After': '5'}},
        );
      }
      const status = err.code === 'FILE_TOO_LARGE' ? 413 : 422;
      return Response.json({error: err.message, recovery: err.recovery, code: err.code}, {status, headers});
    }
    if (request.signal.aborted) {
      return new Response(null, {status: 499, headers});
    }
    return Response.json(
      {
        error: 'Could not parse this .apkg file.',
        recovery: 'Re-export from Anki with "Support older Anki versions" checked, or export as a .tsv text file.',
      },
      {status: 422, headers},
    );
  }
}
