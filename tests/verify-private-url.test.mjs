import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {parseArgs, validateTargetUrl, verifyDeployment} from '../ops/verify-private-url.mjs';

const VALID_SHA = '07e4ce8e1234567890abcdef1234567890abcdef';
const OTHER_SHA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const GUEST_HTML = `<!doctype html><html><body><main class="land">
  <h1>NEET-PG and INI-CET practice that remembers what you miss</h1>
  <form method="post" action="/start"><button type="submit">Start my baseline</button></form>
</main></body></html>`;

const SIGN_IN_HTML = `<!doctype html><html><body><main>
  <h1>Sign in to Recall</h1>
  <p>Recall is invite-only during the pilot.</p>
</main></body></html>`;

async function withServer(t, handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => {
    server.closeAllConnections?.();
    server.close(resolve);
  }));
  const {port} = server.address();
  return `http://127.0.0.1:${port}`;
}

test('validateTargetUrl enforces clean HTTPS URLs outside loopback', () => {
  assert.equal(validateTargetUrl('https://recall.example.com').origin, 'https://recall.example.com');
  assert.equal(validateTargetUrl('https://recall.example.com/').origin, 'https://recall.example.com');
  assert.equal(validateTargetUrl('http://127.0.0.1:3000').origin, 'http://127.0.0.1:3000');
  assert.throws(() => validateTargetUrl('http://recall.example.com'), /clean HTTPS URL/);
  assert.throws(() => validateTargetUrl('https://user:pass@recall.example.com'), /clean HTTPS URL/);
  assert.throws(() => validateTargetUrl('https://recall.example.com/?token=1'), /clean HTTPS URL/);
  assert.throws(() => validateTargetUrl('https://recall.example.com/#frag'), /clean HTTPS URL/);
  assert.throws(() => validateTargetUrl('https://recall.example.com/subpath'), /root URL/);
});

test('parseArgs validates flags and commit SHA format', () => {
  const parsed = parseArgs([
    'https://recall.example.com',
    '--expect-commit',
    VALID_SHA.toUpperCase(),
    '--mode',
    'guest',
    '--attempts',
    '3',
    '--retry-delay-ms',
    '100',
    '--timeout-ms',
    '2000',
  ]);
  assert.equal(parsed.url, 'https://recall.example.com');
  assert.equal(parsed.expectCommit, VALID_SHA);
  assert.equal(parsed.mode, 'guest');
  assert.equal(parsed.attempts, 3);
  assert.equal(parsed.retryDelayMs, 100);
  assert.equal(parsed.timeoutMs, 2000);

  assert.throws(() => parseArgs([]), /HTTPS URL/);
  assert.throws(() => parseArgs(['https://recall.example.com', '--expect-commit', 'short']), /40-character/);
  assert.throws(() => parseArgs(['https://recall.example.com', '--mode', 'invalid']), /auto, guest, private/);
});

test('verifyDeployment passes on matching commit SHA and guest landing HTML', async t => {
  const url = await withServer(t, (req, res) => {
    if (req.url === '/build-info') {
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({commit: VALID_SHA}));
      return;
    }
    if (req.url === '/') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      res.end(GUEST_HTML);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const autoResult = await verifyDeployment({
    url,
    expectCommit: VALID_SHA,
    mode: 'auto',
    attempts: 1,
  });
  assert.equal(autoResult.commit, VALID_SHA);
  assert.equal(autoResult.home, 'guest-landing');
  assert.equal(autoResult.attempts, 1);

  const guestResult = await verifyDeployment({
    url,
    expectCommit: VALID_SHA,
    mode: 'guest',
    attempts: 1,
  });
  assert.equal(guestResult.home, 'guest-landing');
});

test('verifyDeployment fails on mismatched commit SHA or missing no-store on /build-info', async t => {
  const mismatchUrl = await withServer(t, (req, res) => {
    if (req.url === '/build-info') {
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({commit: OTHER_SHA}));
      return;
    }
    res.writeHead(200, {'Content-Type': 'text/html'});
    res.end(GUEST_HTML);
  });

  await assert.rejects(
    verifyDeployment({url: mismatchUrl, expectCommit: VALID_SHA, attempts: 1}),
    /commit mismatch/,
  );

  const cacheableUrl = await withServer(t, (req, res) => {
    if (req.url === '/build-info') {
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60'});
      res.end(JSON.stringify({commit: VALID_SHA}));
      return;
    }
    res.writeHead(200, {'Content-Type': 'text/html'});
    res.end(GUEST_HTML);
  });

  await assert.rejects(
    verifyDeployment({url: cacheableUrl, expectCommit: VALID_SHA, attempts: 1}),
    /Cache-Control: no-store/,
  );
});

test('verifyDeployment supports private /sign-in redirect and edge-gated 401/403', async t => {
  const redirectUrl = await withServer(t, (req, res) => {
    if (req.url === '/build-info') {
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({commit: VALID_SHA}));
      return;
    }
    if (req.url === '/') {
      res.writeHead(307, {Location: '/sign-in'});
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const autoRes = await verifyDeployment({
    url: redirectUrl,
    expectCommit: VALID_SHA,
    mode: 'auto',
    attempts: 1,
  });
  assert.equal(autoRes.home, 'sign-in-redirect');

  const privateRes = await verifyDeployment({
    url: redirectUrl,
    expectCommit: VALID_SHA,
    mode: 'private',
    attempts: 1,
  });
  assert.equal(privateRes.home, 'sign-in-redirect');

  await assert.rejects(
    verifyDeployment({url: redirectUrl, expectCommit: VALID_SHA, mode: 'guest', attempts: 1}),
    /--mode guest requires the guest landing page/,
  );

  const signInPageUrl = await withServer(t, (req, res) => {
    if (req.url === '/build-info') {
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({commit: VALID_SHA}));
      return;
    }
    res.writeHead(200, {'Content-Type': 'text/html', 'Cache-Control': 'no-store'});
    res.end(SIGN_IN_HTML);
  });

  const directPrivate = await verifyDeployment({
    url: signInPageUrl,
    expectCommit: VALID_SHA,
    mode: 'private',
    attempts: 1,
  });
  assert.equal(directPrivate.home, 'private-sign-in');

  const edgeGatedUrl = await withServer(t, (_req, res) => {
    res.writeHead(401, {'Content-Type': 'text/plain'});
    res.end('Unauthorized');
  });

  const edgeRes = await verifyDeployment({url: edgeGatedUrl, mode: 'private', attempts: 1});
  assert.equal(edgeRes.edgeGated, true);
  assert.equal(edgeRes.home, 'edge-gated');
});

test('verifyDeployment rejects error shell HTML, fixture preview, and 5xx responses', async t => {
  const badPages = [
    {label: 'unavailable shell', html: '<html><body><h1>Recall isn’t available here</h1></body></html>'},
    {label: 'load error shell', html: '<html><body><h1>Recall couldn’t load</h1></body></html>'},
    {label: 'fixture preview', html: '<html><body>Start my baseline Local fixture preview</body></html>'},
    {label: 'reviewer leak', html: '<html><body>Start my baseline Selected review item</body></html>'},
  ];

  for (const {label, html} of badPages) {
    const url = await withServer(t, (req, res) => {
      if (req.url === '/build-info') {
        res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
        res.end(JSON.stringify({commit: VALID_SHA}));
        return;
      }
      res.writeHead(200, {'Content-Type': 'text/html'});
      res.end(html);
    });
    await assert.rejects(
      verifyDeployment({url, expectCommit: VALID_SHA, attempts: 1}),
      /forbidden content/,
      `expected rejection for ${label}`,
    );
  }

  const serverErrorUrl = await withServer(t, (req, res) => {
    if (req.url === '/build-info') {
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({commit: VALID_SHA}));
      return;
    }
    res.writeHead(502, {'Content-Type': 'text/html'});
    res.end('Bad Gateway');
  });

  await assert.rejects(
    verifyDeployment({url: serverErrorUrl, expectCommit: VALID_SHA, attempts: 1}),
    /server error HTTP 502/,
  );
});

test('verifyDeployment fails on timeout and retries transient failures', async t => {
  const hangingUrl = await withServer(t, (_req, res) => {
    const timer = setTimeout(() => {
      if (!res.writableEnded) {
        res.writeHead(200);
        res.end();
      }
    }, 5000);
    timer.unref();
  });

  await assert.rejects(
    verifyDeployment({url: hangingUrl, expectCommit: VALID_SHA, attempts: 1, timeoutMs: 150}),
    /timed out/,
  );

  let buildInfoCalls = 0;
  const flakyUrl = await withServer(t, (req, res) => {
    if (req.url === '/build-info') {
      buildInfoCalls += 1;
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({commit: buildInfoCalls === 1 ? OTHER_SHA : VALID_SHA}));
      return;
    }
    res.writeHead(200, {'Content-Type': 'text/html'});
    res.end(GUEST_HTML);
  });

  const recovered = await verifyDeployment({
    url: flakyUrl,
    expectCommit: VALID_SHA,
    attempts: 3,
    retryDelayMs: 5,
    timeoutMs: 2000,
  });
  assert.equal(recovered.attempts, 2);
  assert.equal(recovered.commit, VALID_SHA);
});

test('verifyDeployment sends x-vercel-protection-bypass header and detects Vercel SSO redirects', async t => {
  const BYPASS_SECRET = 'test-bypass-secret-value-never-leak';
  let requestCount = 0;
  const protectedUrl = await withServer(t, (req, res) => {
    requestCount += 1;
    if (req.headers['x-vercel-protection-bypass'] !== BYPASS_SECRET) {
      res.writeHead(307, {
        Location: 'https://vercel.com/sso-api?url=https%3A%2F%2Frecall.vercel.app%2F&nonce=abc',
      });
      res.end();
      return;
    }
    if (req.url === '/build-info') {
      res.writeHead(200, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
      res.end(JSON.stringify({commit: VALID_SHA}));
      return;
    }
    if (req.url === '/') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      res.end(GUEST_HTML);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  // Without bypass secret, fails immediately on attempt 1 with actionable Vercel SSO error.
  requestCount = 0;
  await assert.rejects(
    verifyDeployment({
      url: protectedUrl,
      expectCommit: VALID_SHA,
      attempts: 3,
      retryDelayMs: 5,
    }),
    err => {
      assert.match(err.message, /after 1 attempt\(s\)/);
      assert.match(err.message, /Vercel SSO \(vercel\.com\/sso-api\)/);
      assert.match(err.message, /VERCEL_AUTOMATION_BYPASS_SECRET/);
      return true;
    },
  );
  assert.equal(requestCount, 1);

  // With wrong bypass secret, error never leaks the secret value.
  const WRONG_SECRET = 'wrong-secret-must-not-appear';
  await assert.rejects(
    verifyDeployment({
      url: protectedUrl,
      expectCommit: VALID_SHA,
      vercelBypassSecret: WRONG_SECRET,
      attempts: 2,
      retryDelayMs: 5,
    }),
    err => {
      assert.match(err.message, /Vercel SSO/);
      assert.ok(!err.message.includes(WRONG_SECRET), 'error message must never leak bypass secret');
      return true;
    },
  );

  // With valid bypass secret, both /build-info and / succeed.
  const passed = await verifyDeployment({
    url: protectedUrl,
    expectCommit: VALID_SHA,
    vercelBypassSecret: BYPASS_SECRET,
    attempts: 1,
  });
  assert.equal(passed.commit, VALID_SHA);
  assert.equal(passed.home, 'guest-landing');
  assert.equal(passed.attempts, 1);
});
