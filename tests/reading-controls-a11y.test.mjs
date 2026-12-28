import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {READING_POPOVER_SELECTOR, isReadingPopoverFocused} from '../lib/reading-prefs.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('isReadingPopoverFocused returns true only when target or document.activeElement sits inside [data-reading-popover="true"]', () => {
  assert.equal(READING_POPOVER_SELECTOR, '[data-reading-popover="true"]');

  // Server / non-DOM environment returns false safely.
  assert.equal(isReadingPopoverFocused(null), false);
  assert.equal(isReadingPopoverFocused(undefined), false);

  class FakeElement {
    constructor(insidePopover) {
      this.insidePopover = insidePopover;
    }
    closest(selector) {
      return selector === READING_POPOVER_SELECTOR && this.insidePopover ? this : null;
    }
  }

  const prevElement = globalThis.Element;
  const prevDocument = globalThis.document;
  try {
    globalThis.Element = FakeElement;

    const insideEl = new FakeElement(true);
    const outsideEl = new FakeElement(false);

    // Focus inside popover via target.
    globalThis.document = {activeElement: outsideEl};
    assert.equal(isReadingPopoverFocused(insideEl), true);

    // Focus inside popover via document.activeElement fallback (e.g. window/null target).
    globalThis.document = {activeElement: insideEl};
    assert.equal(isReadingPopoverFocused(null), true);
    assert.equal(isReadingPopoverFocused(outsideEl), true);

    // Focus outside popover (both target and activeElement outside) returns false even if a popover exists in DOM.
    globalThis.document = {
      activeElement: outsideEl,
      querySelector: () => insideEl,
    };
    assert.equal(isReadingPopoverFocused(outsideEl), false);
    assert.equal(isReadingPopoverFocused(null), false);
  } finally {
    globalThis.Element = prevElement;
    globalThis.document = prevDocument;
  }
});

test('ReadingControlsButton exposes aria-labelledby heading, Close button with focus restoration, focusout dismissal, and Safari pointer guard', () => {
  const code = src('components/student/ReadingControlsButton.tsx');

  // Visible heading linked via aria-labelledby + explicit Close button.
  assert.match(code, /aria-labelledby=\{titleId\}/);
  assert.match(code, /data-reading-popover="true"/);
  assert.match(code, /<h2 id=\{titleId\}[^>]*>\s*Reading controls\s*<\/h2>/);
  assert.match(code, /aria-label="Close reading controls"/);
  assert.match(code, /import \{X\} from 'lucide-react'/);

  // Focus enters popover on open and restores to trigger on Escape / Close button.
  assert.match(code, /closeBtnRef\.current\?\.focus\(\)/);
  assert.match(code, /triggerRef\.current\?\.focus\(\)/);

  // focusout handler closes popover on focus exit without stealing focus, with Safari relatedTarget === null guard.
  assert.match(code, /addEventListener\('focusout',\s*onFocusOut\)/);
  assert.match(code, /event\.relatedTarget/);
  assert.match(code, /pointerDownInsideRef/);
  assert.match(code, /if \(!next && pointerDownInsideRef\.current\)/);
});

test('all four session shortcut listeners use focus-scoped isReadingPopoverFocused instead of DOM-presence querySelector', () => {
  const files = [
    'components/student/useReviewShortcuts.ts',
    'components/student/usePracticeSession.ts',
    'components/student/HighlightableStem.tsx',
    'components/student/MockReviewClient.tsx',
  ];

  for (const file of files) {
    const code = src(file);
    assert.match(code, /isReadingPopoverFocused\(/, `${file} must call isReadingPopoverFocused`);
    assert.doesNotMatch(
      code,
      /document\.querySelector\(\s*['"]\[data-reading-popover="true"\]['"]\s*\)/,
      `${file} must not block shortcuts by DOM presence of [data-reading-popover="true"]`,
    );
  }
});
