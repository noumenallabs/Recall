import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  EXAM_TOOL_CONTAINER_SELECTOR,
  MODAL_DIALOG_SELECTOR,
  OPEN_MODAL_DIALOG_SELECTOR,
  READING_POPOVER_SELECTOR,
  hasOpenBlockingModal,
  isInsideModalDialog,
} from '../lib/shortcut-guards.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function makeElement(tagName, attrs = {}, parent = null) {
  const normalizedTag = tagName.toLowerCase();
  const attrMap = new Map(Object.entries(attrs).map(([k, v]) => [k.toLowerCase(), v]));

  const matchesSingle = (selector) => {
    const s = selector.trim();
    if (s === 'dialog') return normalizedTag === 'dialog';
    if (s === 'dialog[open]') return normalizedTag === 'dialog' && attrMap.has('open');
    if (s === '[role="dialog"]') return attrMap.get('role') === 'dialog';
    if (s === '[role="alertdialog"]') return attrMap.get('role') === 'alertdialog';
    if (s === '[role="dialog"][aria-modal="true"]') {
      return attrMap.get('role') === 'dialog' && attrMap.get('aria-modal') === 'true';
    }
    if (s === '[role="alertdialog"][aria-modal="true"]') {
      return attrMap.get('role') === 'alertdialog' && attrMap.get('aria-modal') === 'true';
    }
    if (s === '[data-reading-popover="true"]') {
      return attrMap.get('data-reading-popover') === 'true';
    }
    if (s === '[data-exam-tool="calculator"]') {
      return attrMap.get('data-exam-tool') === 'calculator';
    }
    if (s === '[data-exam-tool="labs"]') {
      return attrMap.get('data-exam-tool') === 'labs';
    }
    return false;
  };

  const el = {
    tagName: normalizedTag.toUpperCase(),
    parentElement: parent,
    getAttribute(name) {
      const key = name.toLowerCase();
      return attrMap.has(key) ? String(attrMap.get(key)) : null;
    },
    matches(selector) {
      return selector.split(',').some(matchesSingle);
    },
    closest(selector) {
      let cur = el;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
  };

  return el;
}

function makeDoc(nodes = [], activeElement = null) {
  return {
    activeElement,
    querySelector(selector) {
      return nodes.find((n) => n.matches(selector)) ?? null;
    },
    querySelectorAll(selector) {
      return nodes.filter((n) => n.matches(selector));
    },
  };
}

test('hasOpenBlockingModal returns false when no modal or popover is open (including closed <dialog> and desktop exam tools)', () => {
  const closedSheet = makeElement('dialog');
  const desktopLabs = makeElement('aside', {role: 'region', 'data-exam-tool': 'labs'});
  const desktopCalc = makeElement('section', {role: 'region', 'data-exam-tool': 'calculator'});
  const pageButton = makeElement('button');
  const doc = makeDoc([closedSheet, desktopLabs, desktopCalc, pageButton], pageButton);

  assert.equal(hasOpenBlockingModal(pageButton, {doc}), false);
  assert.equal(hasOpenBlockingModal(pageButton, {doc, ignoreExamToolDialogs: true}), false);
  assert.equal(hasOpenBlockingModal(desktopCalc, {doc}), false);
  assert.equal(hasOpenBlockingModal(desktopLabs, {doc, ignoreExamToolDialogs: true}), false);
  assert.equal(hasOpenBlockingModal(null, {doc: null}), false);
});

test('hasOpenBlockingModal blocks when any native <dialog open> exists, even if event target is document body', () => {
  const openSheet = makeElement('dialog', {open: ''});
  const body = makeElement('body');
  const doc = makeDoc([openSheet, body], body);

  assert.equal(hasOpenBlockingModal(body, {doc}), true);
  assert.equal(hasOpenBlockingModal(body, {doc, ignoreExamToolDialogs: true}), true);
});

test('hasOpenBlockingModal blocks when fallback <dialog open aria-modal="true"> or ARIA modal is open', () => {
  const fallbackDialog = makeElement('dialog', {open: '', 'aria-modal': 'true'});
  const ariaDialog = makeElement('div', {role: 'dialog', 'aria-modal': 'true'});
  const ariaAlertDialog = makeElement('div', {role: 'alertdialog', 'aria-modal': 'true'});
  const body = makeElement('body');

  for (const modal of [fallbackDialog, ariaDialog, ariaAlertDialog]) {
    const doc = makeDoc([modal, body], body);
    assert.equal(hasOpenBlockingModal(body, {doc}), true);
    assert.equal(hasOpenBlockingModal(body, {doc, ignoreExamToolDialogs: true}), true);
  }
});

test('hasOpenBlockingModal blocks when event target or document.activeElement is inside dialog, role="dialog", or role="alertdialog"', () => {
  const dialog = makeElement('dialog');
  const dialogBtn = makeElement('button', {}, dialog);
  const roleDialog = makeElement('div', {role: 'dialog'});
  const roleDialogBtn = makeElement('button', {}, roleDialog);
  const roleAlertDialog = makeElement('div', {role: 'alertdialog'});
  const roleAlertBtn = makeElement('button', {}, roleAlertDialog);
  const body = makeElement('body');

  for (const btn of [dialogBtn, roleDialogBtn, roleAlertBtn]) {
    assert.equal(isInsideModalDialog(btn), true);
    assert.equal(hasOpenBlockingModal(btn, {doc: makeDoc([body], body)}), true);
    assert.equal(hasOpenBlockingModal(body, {doc: makeDoc([body], btn)}), true);
  }

  // Text-like target with parentElement inside a dialog is also recognized.
  const textTarget = {parentElement: dialogBtn};
  assert.equal(isInsideModalDialog(textTarget), true);
  assert.equal(hasOpenBlockingModal(textTarget, {doc: makeDoc([body], body)}), true);
});

test('hasOpenBlockingModal blocks when [data-reading-popover="true"] is open, including for ExamTools', () => {
  const popover = makeElement('div', {role: 'dialog', 'data-reading-popover': 'true'});
  const body = makeElement('body');
  const doc = makeDoc([popover, body], body);

  assert.equal(hasOpenBlockingModal(body, {doc}), true);
  assert.equal(hasOpenBlockingModal(body, {doc, ignoreExamToolDialogs: true}), true);
});

test('ignoreExamToolDialogs allows mobile exam-tool <Sheet> dialogs for ExamTools while still blocking session shortcuts and non-tool modals', () => {
  const calcSheet = makeElement('dialog', {open: '', 'data-exam-tool': 'calculator'});
  const calcCloseBtn = makeElement('button', {'aria-label': 'Close'}, calcSheet);
  const labsSheet = makeElement('dialog', {open: '', 'aria-modal': 'true', 'data-exam-tool': 'labs'});
  const labsCloseBtn = makeElement('button', {'aria-label': 'Close'}, labsSheet);
  const moreSheet = makeElement('dialog', {open: ''});

  // Mobile calculator sheet: blocks session shortcuts, allowed for ExamTools.
  const calcDoc = makeDoc([calcSheet, calcCloseBtn], calcCloseBtn);
  assert.equal(hasOpenBlockingModal(calcCloseBtn, {doc: calcDoc}), true);
  assert.equal(hasOpenBlockingModal(calcCloseBtn, {doc: calcDoc, ignoreExamToolDialogs: true}), false);

  // Mobile labs sheet (including fallback aria-modal="true"): blocks session shortcuts, allowed for ExamTools.
  const labsDoc = makeDoc([labsSheet, labsCloseBtn], labsCloseBtn);
  assert.equal(hasOpenBlockingModal(labsCloseBtn, {doc: labsDoc}), true);
  assert.equal(hasOpenBlockingModal(labsCloseBtn, {doc: labsDoc, ignoreExamToolDialogs: true}), false);

  // If a non-exam-tool modal is also open, ExamTools must still be blocked.
  const bothDoc = makeDoc([calcSheet, moreSheet], calcCloseBtn);
  assert.equal(hasOpenBlockingModal(calcCloseBtn, {doc: bothDoc, ignoreExamToolDialogs: true}), true);
});

test('all five shortcut handlers wire hasOpenBlockingModal and BasicCalculator marks mobile Sheet with dataExamTool="calculator"', () => {
  assert.equal(MODAL_DIALOG_SELECTOR, 'dialog, [role="dialog"], [role="alertdialog"]');
  assert.match(OPEN_MODAL_DIALOG_SELECTOR, /dialog\[open\]/);
  assert.equal(READING_POPOVER_SELECTOR, '[data-reading-popover="true"]');
  assert.match(EXAM_TOOL_CONTAINER_SELECTOR, /data-exam-tool="calculator"/);
  assert.match(EXAM_TOOL_CONTAINER_SELECTOR, /data-exam-tool="labs"/);

  for (const file of [
    'components/student/useReviewShortcuts.ts',
    'components/student/usePracticeSession.ts',
    'components/student/HighlightableStem.tsx',
    'components/student/ExamTools.tsx',
    'components/student/MockReviewClient.tsx',
  ]) {
    const content = src(file);
    assert.match(content, /from ['"]\.\.\/\.\.\/lib\/shortcut-guards['"]/, `${file} should import lib/shortcut-guards`);
    assert.match(content, /hasOpenBlockingModal\(/, `${file} should call hasOpenBlockingModal`);
  }

  assert.match(
    src('components/student/ExamTools.tsx'),
    /hasOpenBlockingModal\(event\.target,\s*\{\s*ignoreExamToolDialogs:\s*true\s*\}\)/,
  );
  assert.match(src('components/student/HighlightableStem.tsx'), /isInsideModalDialog\(/);
  assert.match(
    src('components/student/BasicCalculator.tsx'),
    /<Sheet\b[^>]*dataExamTool="calculator"/,
  );
});
