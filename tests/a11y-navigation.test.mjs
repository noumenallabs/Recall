// Accessibility contracts for WCAG 2.4.1 (Bypass Blocks), 2.4.7 (Focus Visible),
// and 2.4.11 (Focus Not Obscured - Minimum).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('globals.css defines token-based global scroll-padding and preserves student-sticky override', () => {
  const css = src('app/globals.css');
  assert.match(
    css,
    /html\s*\{[^}]*scroll-padding-top:\s*calc\(var\(--nav-h\)\s*\+\s*var\(--space-4\)\s*\+\s*env\(safe-area-inset-top\)\);/,
    'html sets scroll-padding-top using --nav-h, --space-4, and safe-area-inset-top',
  );
  assert.match(
    css,
    /html\s*\{[^}]*scroll-padding-bottom:\s*calc\(var\(--nav-h\)\s*\+\s*var\(--space-4\)\s*\+\s*env\(safe-area-inset-bottom\)\);/,
    'html sets scroll-padding-bottom using --nav-h, --space-4, and safe-area-inset-bottom',
  );
  assert.match(
    css,
    /@media\s*\(min-width:\s*960px\)\s*\{[\s\S]*?html\s*\{[^}]*scroll-padding-bottom:\s*calc\(var\(--space-4\)\s*\+\s*env\(safe-area-inset-bottom\)\);/,
    'desktop media query adjusts scroll-padding-bottom when .ui-nav is hidden',
  );
  assert.match(
    css,
    /html:has\(\.student-sticky\)\s*\{\s*scroll-padding-bottom:\s*calc\(var\(--sticky-footer-h,\s*132px\)\s*\+\s*var\(--space-4\)\s*\+\s*env\(safe-area-inset-bottom,\s*0px\)\);\s*\}/,
    '.student-sticky reserves --sticky-footer-h + --space-4 + safe-area for scroll-padding-bottom',
  );
  assert.match(
    css,
    /html:has\(\.rd-log-sticky\)\s*\{\s*scroll-padding-bottom:\s*calc\(var\(--nav-h\)\s*\+\s*var\(--sticky-footer-h,\s*132px\)\s*\+\s*var\(--space-4\)\s*\+\s*env\(safe-area-inset-bottom,\s*0px\)\);\s*\}/,
    '.rd-log-sticky reserves --nav-h + --sticky-footer-h + --space-4 + safe-area for scroll-padding-bottom on mobile',
  );
  assert.match(
    css,
    /@media\s*\(min-width:\s*960px\)\s*\{\s*html:has\(\.rd-log-sticky\)\s*\{\s*scroll-padding-bottom:\s*calc\(var\(--space-4\)\s*\+\s*env\(safe-area-inset-bottom\)\);\s*\}\s*\}/,
    'desktop media query resets scroll-padding-bottom for .rd-log-sticky when it becomes position: static',
  );
});

test('LogFlow measures .rd-log-sticky height into --sticky-footer-h via useStickyFooterHeight', () => {
  const hook = src('components/student/useStickyFooterHeight.ts');
  const logFlow = src('components/student/LogFlow.tsx');
  const screens = src('app/styles/redesign-screens.css');

  assert.match(hook, /ResizeObserver/);
  assert.match(hook, /setProperty\('--sticky-footer-h'/);
  assert.match(hook, /removeProperty\('--sticky-footer-h'\)/);
  assert.match(logFlow, /useStickyFooterHeight/);
  const stickyRefMatches = logFlow.match(/<div\s+ref=\{stickyFooterRef\}\s+className="rd-log-sticky">/g) ?? [];
  assert.equal(stickyRefMatches.length, 2, 'both Step 1 and Step 2 .rd-log-sticky containers attach stickyFooterRef');
  assert.match(
    screens,
    /\.rd-log-form\s*\{[^}]*padding-bottom:\s*calc\(var\(--nav-h\)\s*\+[^;]*env\(safe-area-inset-bottom,\s*0px\)\);/,
    '.rd-log-form mobile bottom padding clears --nav-h and safe-area-inset-bottom',
  );
});

test('interactive rows inside overflow: hidden containers use inset 2px focus-visible rings', () => {
  const globals = src('app/globals.css');
  const screens = src('app/styles/redesign-screens.css');

  assert.match(
    globals,
    /\.ui-nav--inline\s+\.ui-nav__link:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--focus\);[^}]*outline-offset:\s*-2px;/,
  );
  for (const selector of ['\\.rd-bank-concept-row', '\\.rd-log-row', '\\.rd-set-row']) {
    assert.match(
      screens,
      new RegExp(`${selector}:focus-visible\\s*\\{[^}]*outline:\\s*2px solid var\\(--focus\\);[^}]*outline-offset:\\s*-2px;`),
      `${selector} uses inset 2px --focus outline`,
    );
  }
});

test('student chrome renders a skip link to a focusable #main-content target on non-focus routes', () => {
  const appBar = src('components/ui/StudentAppBar.tsx');
  const home = src('app/page.tsx');
  const layout = src('app/(student)/layout.tsx');

  // Skip link is omitted on focus paths because StudentAppBar returns null early.
  assert.match(appBar, /if \(isFocusPath\(pathname\)\) return null;/);
  assert.match(appBar, /<a className="skip" href="#main-content">[\s\S]*?Skip to main content[\s\S]*?<\/a>/);
  // The skip link is the first child of the <header> banner landmark (AppBar's `lead`), so it is
  // never content outside a landmark, whatever else Next keeps earlier in the DOM.
  assert.match(appBar, /lead=\{\s*<a className="skip" href="#main-content">/);
  const bar = src('components/ui/AppBar.tsx');
  assert.match(bar, /<header className=\{cx\('ui-appbar', className\)\}>\s*\{lead\}\s*<div className="ui-appbar__inner">/);

  assert.match(home, /<main id="main-content" tabIndex=\{-1\} className="student-main">/);
  assert.doesNotMatch(layout, /id="main-content"/);
});
