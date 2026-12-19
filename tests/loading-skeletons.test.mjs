// Contract tests for route loading skeletons, reduced-motion styling, and pending button/link states.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';

const file = (rel) => new URL(`../${rel}`, import.meta.url);
const src = (rel) => readFileSync(file(rel), 'utf8');

test('no route-level loading.tsx files exist and /diagnostic stays in app/(student)/', () => {
  const forbidden = [
    'app/loading.tsx',
    'app/(student)/loading.tsx',
    'app/(student)/progress/loading.tsx',
    'app/(student)/bank/loading.tsx',
    'app/(student)/practice/loading.tsx',
    'app/(student)/bank/practice/loading.tsx',
    'app/(student-ssr)',
  ];
  for (const rel of forbidden) {
    assert.ok(
      !existsSync(file(rel)),
      `${rel} must not exist so BottomNav pending-tab state, redirects, 404s, and no-JS /diagnostic stay intact`,
    );
  }
  assert.ok(existsSync(file('app/(student)/diagnostic/page.tsx')), 'expected /diagnostic inside app/(student)/');
});

test('Skeleton primitive announces status on containers and hides shimmer blocks from assistive tech', () => {
  const sk = src('components/ui/Skeleton.tsx');
  assert.match(sk, /aria-hidden="true"/);
  assert.match(sk, /role="status"/);
  assert.match(sk, /aria-label=\{label\}/);
});

test('all skeleton components render inside the caller main landmark without nesting <main>', () => {
  const skeletons = src('components/student/LoadingSkeletons.tsx').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(skeletons, /<main\b/, 'LoadingSkeletons must not render a nested <main>');
  assert.doesNotMatch(skeletons, /<(?:BottomNav|StudentAppBar)\b/, 'LoadingSkeletons must not duplicate navigation chrome');
});

test('student routes stream skeletons inside a <main> landmark Suspense boundary', () => {
  const routes = [
    {rel: 'app/page.tsx', fallback: /<main[^>]*>[\s\S]*?<Suspense fallback=\{<HomeSkeleton \/>\}>/},
    {rel: 'app/(student)/progress/page.tsx', fallback: /<main[^>]*>[\s\S]*?<Suspense fallback=\{<ProgressSkeleton \/>\}>/},
    {rel: 'app/(student)/bank/page.tsx', fallback: /<main[^>]*>[\s\S]*?<Suspense fallback=\{<BankSkeleton \/>\}>/},
    {rel: 'app/(student)/practice/page.tsx', fallback: /<main[^>]*>[\s\S]*?<Suspense fallback=\{<PracticeSkeleton \/>\}>/},
    {rel: 'app/(student)/bank/practice/page.tsx', fallback: /<main[^>]*>[\s\S]*?<Suspense fallback=\{<PracticeSkeleton label="Loading practice set" \/>\}>/},
  ];
  for (const {rel, fallback} of routes) {
    assert.match(src(rel), fallback, `expected ${rel} to stream its skeleton inside <main>`);
  }
  const homePage = src('app/page.tsx');
  // Home keeps its app bar and bottom nav (via StudentShell) outside the streamed region.
  assert.match(homePage, /<StudentShell[\s\S]*<main[^>]*>[\s\S]*<Suspense/);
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
  assert.match(today, /<PendingLink[^>]*href="\/bank"/);
});

test('SetBuilder wraps startSet() with useTransition() and passes loading state to Button', () => {
  const sb = src('components/student/SetBuilder.tsx');
  assert.match(sb, /useTransition/);
  assert.match(sb, /startTransition\(\(\) => \{\s*router\.push\(/);
  assert.match(sb, /loading=\{isPending\}/);
});
