import {revalidatePath} from 'next/cache';
import {NextResponse, type NextRequest} from 'next/server';
import {
  isValidSittingDate,
  onboardingEnabled,
  sanitizeNextPath,
  type ExamKey,
} from '../../../lib/onboarding';
import {finishOnboarding, saveOnboardingPaper} from '../../../lib/traps';
import {normalizeFocusSubjects} from '../../../lib/focus-subjects';

// Plain HTML form POST handler for /onboarding so setup and "Skip setup" work with JavaScript off.
// Because the site sends Referrer-Policy: no-referrer, browsers send Origin: null on same-origin
// form POSTs, which Next.js Server Actions reject; this route checks Sec-Fetch-Site like /start.
export async function POST(req: NextRequest) {
  if (!onboardingEnabled()) return new NextResponse(null, {status: 404});

  const site = req.headers.get('sec-fetch-site');
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const sameSite = site
    ? site === 'same-origin' || site === 'none'
    : !origin || (origin !== 'null' && new URL(origin).host === host);
  if (!sameSite) return new NextResponse(null, {status: 403});

  const formData = await req.formData();
  const intent = String(formData.get('intent') ?? 'complete') === 'skip' ? 'skip' : 'complete';
  const rawNext = formData.get('nextPath');
  const safeNext = sanitizeNextPath(typeof rawNext === 'string' ? rawNext : null, '');

  if (intent === 'complete') {
    const exam: ExamKey = String(formData.get('exam') ?? '') === 'inicet' ? 'inicet' : 'neetpg';
    const rawSitting = String(formData.get('targetSitting') ?? '').trim();
    const sitting = rawSitting ? rawSitting : null;
    if (sitting && !isValidSittingDate(sitting)) {
      const back = safeNext ? `/onboarding?next=${encodeURIComponent(safeNext)}` : '/onboarding';
      return new NextResponse(null, {status: 303, headers: {Location: back}});
    }
    const rawMinutes = Number(formData.get('dailyMinutes'));
    const dailyMinutes =
      Number.isInteger(rawMinutes) && rawMinutes >= 15 && rawMinutes <= 360 ? rawMinutes : 60;
    const rawFocus = formData
      .getAll('focusSubjects')
      .filter((v): v is string => typeof v === 'string' && v.trim() !== '');
    const checkedFocus = normalizeFocusSubjects(rawFocus);
    if (!checkedFocus.ok) {
      const back = safeNext ? `/onboarding?next=${encodeURIComponent(safeNext)}` : '/onboarding';
      return new NextResponse(null, {status: 303, headers: {Location: back}});
    }
    try {
      const saved = await saveOnboardingPaper(exam, sitting, dailyMinutes, checkedFocus.subjects);
      if (!saved) return new NextResponse(null, {status: 303, headers: {Location: '/'}});
    } catch {
      return new NextResponse(null, {status: 303, headers: {Location: '/onboarding'}});
    }
  }

  const rawDest = String(formData.get('destination') ?? '');
  const destination = safeNext
    ? safeNext
    : rawDest === '/log' && intent !== 'skip'
      ? '/log'
      : '/';

  try {
    const finished = await finishOnboarding(intent);
    if (!finished) return new NextResponse(null, {status: 303, headers: {Location: '/'}});
  } catch {
    return new NextResponse(null, {status: 303, headers: {Location: '/onboarding'}});
  }

  revalidatePath('/');
  revalidatePath('/practice');
  revalidatePath('/onboarding');
  revalidatePath('/progress');
  revalidatePath('/settings');
  return new NextResponse(null, {status: 303, headers: {Location: destination}});
}
