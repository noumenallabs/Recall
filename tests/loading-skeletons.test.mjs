// Contract tests for route loading skeletons, reduced-motion styling, and pending button/link states.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';

const file = (rel) => new URL(`../${rel}`, import.meta.url);
const src = (rel) => readFileSync(file(rel), 'utf8');

test('all required route loading.tsx boundaries exist without a root app/loading.tsx', () => {
  const routes = [
    'app/(student)/loading.tsx',
    'app/(student)/progress/loading.tsx',
    'app/(student)/bank/loading.tsx',
    'app/(student)/practice/loading.tsx',
    'app/(student)/bank/practice/loading.tsx',
  ];
  for (const rel of routes) {
    assert.ok(existsSync(file(rel)), `expected ${rel} to exist`);
  }
  assert.ok(
    !existsSync(file('app/loading.tsx')),
    'root app/loading.tsx must not exist because it wraps 404/redirect/no-JS routes in Suspense',
  );
});

test('Skeleton primitive announces status on containers and hides shimmer blocks from assistive tech', () => {
  const sk = src('components/ui/Skeleton.tsx');
  assert.match(sk, /aria-hidden="true"/);
  assert.match(sk, /role="status"/);
  assert.match(sk, /aria-label=\{label\}/);
});

test('focus-mode practice skeletons omit BottomNav and StudentAppBar', () => {
  for (const rel of ['app/(student)/practice/loading.tsx', 'app/(student)/bank/practice/loading.tsx']) {
    const content = src(rel);
    assert.doesNotMatch(content, /BottomNav|StudentAppBar/, `${rel} must remain focus-mode chrome`);
  }
});

test('Home page streams HomeSkeleton inside Suspense for authenticated students with StudentAppBar and BottomNav intact', () => {
  const homePage = src('app/page.tsx');
  assert.match(homePage, /<StudentAppBar/);
  assert.match(homePage, /<Suspense fallback=\{<HomeSkeleton \/>\}>/);
  assert.match(homePage, /<BottomNav/);
});

test('prefers-reduced-motion replaces skeleton shimmer with a calm static fill', () => {
  const css = src('app/globals.css');
  assert.match(css, /@keyframes ui-skeleton-shimmer/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ui-skeleton\s*\{[\s\S]*animation:\s*none !important;[\s\S]*background:\s*var\(--skeleton-base\);/);
});

test('LinkButton and Today secondary link use useLinkStatus() with spinner and aria-busy', () => {
  const pendingLink = src('components/ui/PendingLink.tsx');
  assert.match(pendingLink, /'use client'/);
  assert.match(pendingLink, /useLinkStatus/);
  assert.match(pendingLink, /aria-busy=/);
  assert.match(pendingLink, /ui-spinner/);

  const button = src('components/ui/Button.tsx');
  assert.doesNotMatch(button, /^'use client'/, 'Button.tsx must stay Server-Component-safe for buttonClassName');
  assert.match(button, /<PendingLink/);

  const today = src('components/student/Today.tsx');
  assert.match(today, /<PendingLink[^>]*href="\/hunt"/);
});

test('SetBuilder wraps startSet() with useTransition() and passes loading state to Button', () => {
  const sb = src('components/student/SetBuilder.tsx');
  assert.match(sb, /useTransition/);
  assert.match(sb, /startTransition\(\(\) => \{\s*router\.push\(/);
  assert.match(sb, /loading=\{isPending\}/);
});
