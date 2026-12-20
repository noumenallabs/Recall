import {NextResponse, type NextRequest} from 'next/server';
import {startGuest} from '../../lib/session';
import {onboardingEnabled} from '../../lib/onboarding';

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
    if (result === 'guest-onboarding' || result === 'guest' || result === 'member') {
      return NextResponse.json(
        {ok: true, role: result === 'member' ? 'member' : 'guest'},
        {status: 200, headers: {'Cache-Control': 'no-store'}},
      );
    }
    return NextResponse.json({ok: false, message: 'Could not renew guest session.'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
  }
  // When onboarding is enabled, send new guests to /onboarding (which has a one-click skip);
  // everyone else goes straight to Today's paper. The baseline is optional and offered on Home.
  const guestDest = result === 'guest-onboarding' && onboardingEnabled()
    ? '/onboarding'
    : '/practice';
  const location = result === 'guest-onboarding' || result === 'guest'
    ? guestDest
    : result === 'member'
      ? '/'
      : '/?guest=failed';
  return new NextResponse(null, {status: 303, headers: {Location: location}});
}
