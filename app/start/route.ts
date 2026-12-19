import {NextResponse, type NextRequest} from 'next/server';
import {startGuest} from '../../lib/session';

// Guest start as a plain form POST: the browser follows a normal 303 redirect and stores the
// session cookie itself, so it works before the page's scripts load and with JavaScript off.
export async function POST(req: NextRequest) {
  // Refuse cross-site posts (a page elsewhere must not swap a visitor's guest account).
  // Browsers send Sec-Fetch-Site; with the site's no-referrer policy, Origin is "null" even for
  // same-origin form posts, so Origin is only the fallback for clients without Sec-Fetch-Site.
  const site = req.headers.get('sec-fetch-site');
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const sameSite = site ? site === 'same-origin' || site === 'none'
    : !origin || (origin !== 'null' && new URL(origin).host === host);
  if (!sameSite) return new NextResponse(null, {status: 403});
  let result: Awaited<ReturnType<typeof startGuest>> = false;
  try { result = await startGuest(); } catch { /* falls through to the retry message */ }
  const wantsJson = (req.headers.get('accept') ?? '').includes('application/json')
    || req.headers.get('x-recall-renew') === '1';
  if (wantsJson) {
    if (result === 'guest' || result === 'member') {
      return NextResponse.json({ok: true, role: result}, {status: 200, headers: {'Cache-Control': 'no-store'}});
    }
    return NextResponse.json({ok: false, message: 'Could not renew guest session.'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
  // Setup is optional: a new guest lands on the first baseline question. Exam and sitting month
  // can be set later from the baseline result or Settings.
  const guestDest = '/diagnostic?from=start';
  const location = result === 'guest' ? guestDest : result === 'member' ? '/' : '/?guest=failed';
  return new NextResponse(null, {status: 303, headers: {Location: location}});
}
