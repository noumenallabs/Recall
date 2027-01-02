import {cookies} from 'next/headers';
import {revalidatePath} from 'next/cache';
import {errorCode, restoreMyData} from '../../../../lib/traps';
import {
  BACKUP_ARRAY_DOMAINS,
  isRestoreMode,
  MAX_BACKUP_BYTES,
  parseBackupJsonText,
  type BackupDomainCounts,
  type BackupRestoreResult,
  type RestoreMode,
} from '../../../../lib/backup-restore';
import {isTextSizePref, isThemePref, TEXT_SIZE_COOKIE, THEME_COOKIE} from '../../../../lib/reading-prefs';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {'cache-control': 'private, no-store'};
const MAX_MULTIPART_OVERHEAD = 65_536;

function buildLocalPreviewResult(
  payload: Record<string, unknown>,
  schemaVersion: number | null,
  prefsCount: number,
  mode: RestoreMode,
  dryRun: boolean,
): BackupRestoreResult {
  const counts: BackupDomainCounts = {
    gtLogs: Array.isArray(payload.gtLogs) ? payload.gtLogs.length : 0,
    entries: Array.isArray(payload.entries) ? payload.entries.length : 0,
    studentConcepts: Array.isArray(payload.studentConcepts) ? payload.studentConcepts.length : 0,
    attempts: Array.isArray(payload.attempts) ? payload.attempts.length : 0,
    schedule: Array.isArray(payload.schedule) ? payload.schedule.length : 0,
    diagnostics: Array.isArray(payload.diagnostics) ? payload.diagnostics.length : 0,
    questionNotes: Array.isArray(payload.questionNotes) ? payload.questionNotes.length : 0,
    questionHighlights: Array.isArray(payload.questionHighlights) ? payload.questionHighlights.length : 0,
    bookmarkTags: Array.isArray(payload.bookmarkTags) ? payload.bookmarkTags.length : 0,
    flashcardDecks: Array.isArray(payload.flashcardDecks) ? payload.flashcardDecks.length : 0,
    flashcards: Array.isArray(payload.flashcards) ? payload.flashcards.length : 0,
    savedItemTags: Array.isArray(payload.savedItemTags) ? payload.savedItemTags.length : 0,
    prefs: prefsCount,
  };
  if (!dryRun && mode === 'settings') {
    for (const domain of BACKUP_ARRAY_DOMAINS) {
      counts[domain] = 0;
    }
  }
  return {
    dryRun,
    mode,
    schemaVersion,
    counts,
    skipped: {
      total: 0,
      entries: 0,
      studentConcepts: 0,
      attempts: 0,
      schedule: 0,
      diagnostics: 0,
      questionNotes: 0,
      questionHighlights: 0,
      savedItemTags: 0,
      retiredItems: [],
      retiredConcepts: [],
    },
  };
}

export async function POST(request: Request) {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > MAX_BACKUP_BYTES + MAX_MULTIPART_OVERHEAD) {
      return Response.json(
        {
          code: 'FILE_TOO_LARGE',
          error: 'This backup file exceeds the 5 MB limit.',
          recovery: 'Choose an unmodified recall-my-data.json file under 5 MB.',
        },
        {status: 413, headers: NO_STORE_HEADERS},
      );
    }
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      {
        code: 'INVALID_REQUEST',
        error: 'Could not read the uploaded backup.',
        recovery: 'Select recall-my-data.json and try again.',
      },
      {status: 400, headers: NO_STORE_HEADERS},
    );
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return Response.json(
      {
        code: 'MISSING_FILE',
        error: 'No backup file was provided.',
        recovery: 'Choose a recall-my-data.json file downloaded from Recall Settings.',
      },
      {status: 400, headers: NO_STORE_HEADERS},
    );
  }

  if (file.size > MAX_BACKUP_BYTES) {
    return Response.json(
      {
        code: 'FILE_TOO_LARGE',
        error: 'This backup file exceeds the 5 MB limit.',
        recovery: 'Choose an unmodified recall-my-data.json file under 5 MB.',
      },
      {status: 413, headers: NO_STORE_HEADERS},
    );
  }

  const rawMode = formData.get('mode');
  const mode: RestoreMode = rawMode === null || rawMode === '' ? 'merge' : isRestoreMode(rawMode) ? rawMode : ('' as RestoreMode);
  if (!mode) {
    return Response.json(
      {
        code: 'INVALID_MODE',
        error: 'Choose Merge, Replace, or Settings only.',
        recovery: 'Pick one of the three restore modes and try again.',
      },
      {status: 400, headers: NO_STORE_HEADERS},
    );
  }

  const rawDryRun = formData.get('dryRun');
  const dryRun = rawDryRun !== 'false';

  const confirmReplace = formData.get('confirmReplace') === 'true';
  if (!dryRun && mode === 'replace' && !confirmReplace) {
    return Response.json(
      {
        code: 'CONFIRMATION_REQUIRED',
        error: 'Confirm that you want to replace your current profile before continuing.',
        recovery: 'Tick the confirmation checkbox under Replace current profile and try again.',
      },
      {status: 400, headers: NO_STORE_HEADERS},
    );
  }

  let rawText: string;
  try {
    rawText = await file.text();
  } catch {
    return Response.json(
      {
        code: 'INVALID_REQUEST',
        error: 'Could not read the uploaded file.',
        recovery: 'Select recall-my-data.json and try again.',
      },
      {status: 400, headers: NO_STORE_HEADERS},
    );
  }

  const parsed = parseBackupJsonText(rawText, file.size);
  if (!parsed.ok) {
    const status = parsed.code === 'FILE_TOO_LARGE' ? 413 : 422;
    return Response.json(
      {code: parsed.code, error: parsed.error, recovery: parsed.recovery},
      {status, headers: NO_STORE_HEADERS},
    );
  }

  const prefsObj =
    parsed.payload.prefs && typeof parsed.payload.prefs === 'object' && !Array.isArray(parsed.payload.prefs)
      ? (parsed.payload.prefs as Record<string, unknown>)
      : null;

  const appliedPrefs: BackupRestoreResult['appliedPrefs'] = {};
  if (prefsObj && isThemePref(prefsObj.theme)) appliedPrefs.theme = prefsObj.theme;
  if (prefsObj && isTextSizePref(prefsObj.textSize)) appliedPrefs.textSize = prefsObj.textSize;

  if (process.env.LOCAL_KIT === '1') {
    const previewResult = buildLocalPreviewResult(
      parsed.payload,
      parsed.schemaVersion,
      parsed.prefsCount,
      mode,
      dryRun,
    );
    return Response.json(
      {...previewResult, ...(Object.keys(appliedPrefs).length > 0 ? {appliedPrefs} : {})},
      {headers: NO_STORE_HEADERS},
    );
  }

  let result: BackupRestoreResult | null;
  try {
    result = await restoreMyData(parsed.payload, mode, dryRun);
  } catch (err) {
    const code = errorCode(err);
    if (code === '42501') {
      return Response.json(
        {
          code: 'UNAUTHORIZED',
          error: 'Sign in as a student to restore a backup.',
          recovery: 'Sign in or start a student profile and try again.',
        },
        {status: 401, headers: NO_STORE_HEADERS},
      );
    }
    if (code === '22023' || code === '22P02') {
      return Response.json(
        {
          code: 'INVALID_PAYLOAD',
          error: 'This backup file contains invalid or unsupported data.',
          recovery: 'Check that the file is an unmodified recall-my-data.json export and try again.',
        },
        {status: 422, headers: NO_STORE_HEADERS},
      );
    }
    throw err;
  }

  if (!result) {
    return Response.json(
      {
        code: 'UNAUTHORIZED',
        error: 'Your session ended. Sign in again to restore a backup.',
        recovery: 'Refresh the page or sign in again, then re-upload recall-my-data.json.',
      },
      {status: 401, headers: NO_STORE_HEADERS},
    );
  }

  if (!dryRun) {
    if (appliedPrefs.theme !== undefined || appliedPrefs.textSize !== undefined) {
      const jar = await cookies();
      const opts = {path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' as const};
      if (appliedPrefs.theme !== undefined) jar.set(THEME_COOKIE, appliedPrefs.theme, opts);
      if (appliedPrefs.textSize !== undefined) jar.set(TEXT_SIZE_COOKIE, appliedPrefs.textSize, opts);
    }
    revalidatePath('/');
    revalidatePath('/practice');
    revalidatePath('/progress');
    revalidatePath('/bank');
    revalidatePath('/traps');
    revalidatePath('/settings');
    revalidatePath('/settings/paused');
  }

  return Response.json(
    {...result, ...(Object.keys(appliedPrefs).length > 0 ? {appliedPrefs} : {})},
    {headers: NO_STORE_HEADERS},
  );
}
