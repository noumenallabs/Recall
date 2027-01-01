import {readFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {transformSync} from 'next/dist/build/swc/index.js';

const REPO_ROOT = path.resolve(new URL('..', import.meta.url).pathname);

// ---------- 1. Minimal DOM + SWC TSX Loader for React 19 Component Tests ----------

function createMinimalDom() {
  class MiniEvent {
    constructor(type, init = {}) {
      this.type = type;
      this.bubbles = Boolean(init.bubbles);
      this.cancelable = Boolean(init.cancelable);
      this.defaultPrevented = false;
      this.target = null;
      this.currentTarget = null;
      this._stopped = false;
    }
    preventDefault() {
      this.defaultPrevented = true;
    }
    stopPropagation() {
      this._stopped = true;
    }
  }

  class MiniNode {
    constructor(nodeType, nodeName, ownerDocument) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.ownerDocument = ownerDocument;
      this.parentNode = null;
      this.childNodes = [];
      this._listeners = new Map();
    }
    get firstChild() {
      return this.childNodes[0] ?? null;
    }
    get lastChild() {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    get previousSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx > 0 ? this.parentNode.childNodes[idx - 1] : null;
    }
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child, before) {
      if (!before) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(before);
      child.parentNode = this;
      if (idx === -1) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child);
      if (idx !== -1) {
        this.childNodes.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    addEventListener(type, fn) {
      let set = this._listeners.get(type);
      if (!set) {
        set = new Set();
        this._listeners.set(type, set);
      }
      set.add(fn);
    }
    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }
    dispatchEvent(event) {
      event.target = this;
      const chain = [];
      for (let cur = this; cur; cur = cur.parentNode) chain.push(cur);
      if (this.ownerDocument?.defaultView) chain.push(this.ownerDocument.defaultView);
      for (const node of chain) {
        event.currentTarget = node;
        const listeners = node._listeners?.get(event.type);
        if (listeners) {
          for (const fn of [...listeners]) {
            if (typeof fn === 'function') fn.call(node, event);
            else if (fn?.handleEvent) fn.handleEvent(event);
          }
        }
        if (event._stopped || !event.bubbles) break;
      }
      return !event.defaultPrevented;
    }
  }

  class MiniText extends MiniNode {
    constructor(text, ownerDocument) {
      super(3, '#text', ownerDocument);
      this.nodeValue = String(text);
    }
    get textContent() {
      return this.nodeValue;
    }
    set textContent(v) {
      this.nodeValue = String(v);
    }
  }

  class MiniElement extends MiniNode {
    constructor(tagName, ownerDocument) {
      super(1, tagName.toUpperCase(), ownerDocument);
      this.tagName = tagName.toUpperCase();
      this.attributes = new Map();
      this.style = {};
      this.value = '';
      this.disabled = false;
      this.open = false;
      this.selected = false;
      this.defaultSelected = false;
    }
    get options() {
      return this.findAll((el) => el.tagName === 'OPTION');
    }
    get className() {
      return this.attributes.get('class') ?? '';
    }
    set className(v) {
      this.attributes.set('class', String(v));
    }
    get textContent() {
      return this.childNodes.map((c) => c.textContent).join('');
    }
    set textContent(v) {
      this.childNodes = [];
      if (v !== '') this.appendChild(new MiniText(v, this.ownerDocument));
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === 'open') this.open = true;
      if (k === 'disabled') this.disabled = true;
    }
    removeAttribute(k) {
      this.attributes.delete(k);
      if (k === 'open') this.open = false;
      if (k === 'disabled') this.disabled = false;
    }
    getAttribute(k) {
      return this.attributes.has(k) ? this.attributes.get(k) : null;
    }
    hasAttribute(k) {
      return this.attributes.has(k);
    }
    focus() {
      if (this.ownerDocument) this.ownerDocument.activeElement = this;
    }
    contains(other) {
      for (let cur = other; cur; cur = cur.parentNode) {
        if (cur === this) return true;
      }
      return false;
    }
    findAll(pred, out = []) {
      for (const child of this.childNodes) {
        if (child.nodeType === 1) {
          if (pred(child)) out.push(child);
          child.findAll(pred, out);
        }
      }
      return out;
    }
  }

  class MiniDocument extends MiniNode {
    constructor() {
      super(9, '#document', null);
      this.ownerDocument = this;
      this.documentElement = new MiniElement('html', this);
      this.body = new MiniElement('body', this);
      this.documentElement.appendChild(this.body);
      this.appendChild(this.documentElement);
      this.activeElement = this.body;
      this.defaultView = null;
    }
    createElement(tag) {
      return new MiniElement(tag, this);
    }
    createElementNS(_ns, tag) {
      return new MiniElement(tag, this);
    }
    createTextNode(text) {
      return new MiniText(text, this);
    }
    createComment(text) {
      const n = new MiniNode(8, '#comment', this);
      n.nodeValue = String(text);
      return n;
    }
  }

  const document = new MiniDocument();
  const window = {
    document,
    Event: MiniEvent,
    Node: MiniNode,
    Element: MiniElement,
    HTMLElement: MiniElement,
    HTMLInputElement: MiniElement,
    HTMLTextAreaElement: MiniElement,
    HTMLSelectElement: MiniElement,
    HTMLIFrameElement: MiniElement,
    _listeners: new Map(),
    addEventListener(type, fn) {
      let set = this._listeners.get(type);
      if (!set) {
        set = new Set();
        this._listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    },
    navigator: {userAgent: 'node'},
    location: {href: 'http://localhost/'},
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
  document.defaultView = window;
  return {window, document, MiniEvent};
}

function loadTsxModule(relPath) {
  const nodeRequire = createRequire(import.meta.url);
  const cache = new Map();

  function resolveFile(fromDir, spec) {
    const base = path.resolve(fromDir, spec);
    for (const candidate of [base, `${base}.tsx`, `${base}.ts`, `${base}.mjs`, `${base}.js`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
      if (existsSync(candidate)) return candidate;
    }
    return null;
  }

  function load(absPath) {
    if (cache.has(absPath)) return cache.get(absPath).exports;
    const mod = {exports: {}};
    cache.set(absPath, mod);
    const source = readFileSync(absPath, 'utf8');
    const isTs = absPath.endsWith('.ts') || absPath.endsWith('.tsx');
    const isTsx = absPath.endsWith('.tsx');
    const {code} = transformSync(source, {
      filename: absPath,
      jsc: {
        parser: isTs ? {syntax: 'typescript', tsx: isTsx} : {syntax: 'ecmascript', jsx: true},
        transform: {react: {runtime: 'automatic'}},
        target: 'es2022',
      },
      module: {type: 'commonjs'},
    });
    const dir = path.dirname(absPath);
    const localRequire = (spec) => {
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: ({href, children, ...rest}) => React.createElement('a', {href, ...rest}, children),
          useLinkStatus: () => ({pending: false}),
        };
      }
      if (spec === 'lucide-react') {
        const Icon = (props) => React.createElement('svg', {'aria-hidden': props['aria-hidden']});
        return new Proxy({}, {get: (_, k) => (k === '__esModule' ? true : Icon)});
      }
      if (spec.endsWith('/actions') || spec === './actions') {
        const stub = {
          toggleSavedItemAction: async () => ({ok: true, data: {saved: true}}),
          saveQuestionNoteAction: async (_id, text) => ({ok: true, data: {note: text || null}}),
        };
        return {__esModule: true, previewActions: stub, realActions: stub};
      }
      if (spec.endsWith('question-issue-actions')) {
        return {__esModule: true, reportQuestionIssue: async () => ({ok: true})};
      }
      if (spec.startsWith('.')) {
        const resolved = resolveFile(dir, spec);
        if (resolved) return load(resolved);
      }
      return nodeRequire(spec);
    };
    const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) {\n${code}\n})`, {filename: absPath});
    fn(mod.exports, localRequire, mod, absPath, dir);
    return mod.exports;
  }

  return load(path.join(REPO_ROOT, relPath));
}

function make200MockItems() {
  return Array.from({length: 200}, (_, i) => {
    const outcome = i < 40 ? 'wrong' : i < 140 ? 'correct' : 'skipped';
    const key = i % 4;
    const picked = outcome === 'wrong' ? [(key + 1) % 4] : outcome === 'correct' ? [key] : [];
    return {
      itemIndex: i,
      itemId: `item-${i}`,
      versionId: `ver-${i}`,
      sectionIndex: Math.floor(i / 40),
      title: `Concept ${i + 1}`,
      subject: ['Medicine', 'Surgery', 'Pathology', 'Pharmacology'][i % 4],
      stem: `Stem for question ${i + 1}.`,
      options: [0, 1, 2, 3].map((opt) => ({
        text: `Option ${opt} for Q${i + 1}`,
        rationale: `Rationale ${opt} for Q${i + 1}`,
      })),
      selectedIndices: picked,
      answerIndices: [key],
      confidence: outcome === 'skipped' ? null : i < 10 ? 'sure' : 'unsure',
      marked: i % 7 === 0,
      outcome,
      elapsedMs: i % 9 === 0 ? 95_000 : 35_000,
      targetSeconds: 63,
      saved: false,
      note: null,
    };
  });
}

test('MockReviewClient paginates 200 items to 25, expands via Show more, resets on filter change, defers QuestionIssueForm, and isolates card re-renders', async (t) => {
  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    Event: globalThis.Event,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  const {window, document, MiniEvent} = createMinimalDom();
  globalThis.window = window;
  globalThis.document = document;
  globalThis.Node = window.Node;
  globalThis.Element = window.Element;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.Event = MiniEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  t.after(() => {
    for (const [k, v] of Object.entries(prevGlobals)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });

  const {MockReviewClient, MockReviewCard} = loadTsxModule('components/student/MockReviewClient.tsx');
  const {LiveRegionProvider} = loadTsxModule('components/ui/LiveRegion.tsx');

  // Instrument MockReviewCard.type (the function wrapped by React.memo) to count exact renders per card.
  const renderCounts = new Map();
  const origCardType = MockReviewCard.type;
  MockReviewCard.type = function TrackedMockReviewCard(props) {
    renderCounts.set(props.item.itemIndex, (renderCounts.get(props.item.itemIndex) ?? 0) + 1);
    return origCardType(props);
  };
  t.after(() => {
    MockReviewCard.type = origCardType;
  });

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const items = make200MockItems();

  const actions = {
    toggleSavedItemAction: async () => ({ok: true, data: {saved: true}}),
    saveQuestionNoteAction: async (_itemId, text) => ({ok: true, data: {note: text || null}}),
    listBookmarkTagsAction: async () => ({ok: true, data: {tags: [{key: 'custom', label: 'Custom', isPreset: false, count: 0}]}}),
    createBookmarkTagAction: async (label) => ({ok: true, data: {key: label, label, isPreset: false, count: 0}}),
    toggleSavedItemTagAction: async (_itemId, key) => ({ok: true, data: {tags: [key]}}),
  };

  await React.act(async () => {
    root.render(
      React.createElement(
        LiveRegionProvider,
        null,
        React.createElement(MockReviewClient, {
          sessionId: '00000000-0000-4000-8000-000000000001',
          items,
          preview: true,
          actions,
        }),
      ),
    );
  });

  const getCards = () =>
    container.findAll((el) => el.tagName === 'LI' && el.className.split(/\s+/).includes('mp-review-card'));

  // 1. Initial mount renders 25 cards, not 200.
  assert.equal(getCards().length, 25, 'Initial render must mount exactly 25 li.mp-review-card nodes');

  // 2. QuestionIssueForm defers mounting its inner <form> until <details> is toggled open.
  assert.equal(
    container.findAll((el) => el.tagName === 'FORM').length,
    0,
    'Closed QuestionIssueForm disclosures must not mount <form> elements',
  );
  const firstDetails = container.findAll(
    (el) => el.tagName === 'DETAILS' && /Report an issue with this question/.test(el.textContent),
  )[0];
  assert.ok(firstDetails, 'QuestionIssueForm disclosure must be present');
  assert.match(firstDetails.textContent, /Report an issue with this question/);
  await React.act(async () => {
    firstDetails.open = true;
    firstDetails.dispatchEvent(new MiniEvent('toggle', {bubbles: false}));
  });
  assert.equal(
    container.findAll((el) => el.tagName === 'FORM').length,
    1,
    'Opening one QuestionIssueForm disclosure mounts only that card form',
  );

  // 3. Toggling Save on card 1 re-renders ONLY card 1 (cards 2..25 stay untouched).
  for (let i = 0; i < 25; i += 1) assert.equal(renderCounts.get(i), 1, `Card ${i} rendered once initially`);
  renderCounts.clear();

  const card1 = getCards()[0];
  const saveBtn = card1.findAll((el) => el.tagName === 'BUTTON' && el.className.includes('mp-save-btn'))[0];
  assert.ok(saveBtn, 'Card 1 must have Save button');
  await React.act(async () => {
    saveBtn.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.equal(saveBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(renderCounts.get(0), 1, 'Card 1 must re-render once on Save click');
  for (let i = 1; i < 25; i += 1) {
    assert.equal(renderCounts.get(i) ?? 0, 0, `Sibling card ${i + 1} must NOT re-render on Card 1 Save click`);
  }

  // 4. Toggling Note on card 1 re-renders ONLY card 1 (cards 2..25 stay untouched).
  renderCounts.clear();
  const noteBtn = card1.findAll((el) => el.tagName === 'BUTTON' && el.className.includes('mp-note-btn'))[0];
  assert.ok(noteBtn, 'Card 1 must have Note button');
  await React.act(async () => {
    noteBtn.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.equal(noteBtn.getAttribute('aria-expanded'), 'true');
  assert.equal(renderCounts.get(0), 1, 'Card 1 must re-render once on Note click');
  for (let i = 1; i < 25; i += 1) {
    assert.equal(renderCounts.get(i) ?? 0, 0, `Sibling card ${i + 1} must NOT re-render on Card 1 Note click`);
  }

  // 5. Clicking "Show more" expands mounted cards from 25 to 50.
  const findShowMore = () =>
    container.findAll((el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Show more')[0];
  const showMoreBtn = findShowMore();
  assert.ok(showMoreBtn, '"Show more" button must be rendered when visible.length > 25');
  await React.act(async () => {
    showMoreBtn.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.equal(getCards().length, 50, 'Clicking "Show more" must increase mounted cards to 50');

  // 6. Switching filters resets mounted cards to at most 25 and preserves full filter counts.
  const wrongChip = container.findAll((el) => el.tagName === 'BUTTON' && /Wrong\s*\(40\)/.test(el.textContent))[0];
  assert.ok(wrongChip, 'Wrong filter chip must show full count (40)');
  await React.act(async () => {
    wrongChip.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.equal(getCards().length, 25, 'Switching to Wrong (40) filter must reset mounted cards to 25');
  assert.ok(findShowMore(), '"Show more" must remain visible for 40 matching Wrong items');

  // Clicking "Show more" on Wrong (40) shows all 40 and hides "Show more".
  await React.act(async () => {
    findShowMore().dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.equal(getCards().length, 40, 'Showing remaining Wrong items mounts all 40');
  assert.equal(findShowMore(), undefined, '"Show more" must hide when all visible items are shown');

  // 7. A question saved before filtering still shows as saved once the filter is cleared.
  const allChip = container.findAll((el) => el.tagName === 'BUTTON' && /All\s*\(200\)/.test(el.textContent))[0];
  await React.act(async () => {
    allChip.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  const savedAgain = getCards()[0].findAll((el) => el.tagName === 'BUTTON' && el.className.includes('mp-save-btn'))[0];
  assert.equal(savedAgain.getAttribute('aria-pressed'), 'true', 'Saved state survives a filter round trip');

  // 8. Rationales for options that were neither picked nor correct open on demand.
  const othersBtn = getCards()[0].findAll((el) => el.tagName === 'BUTTON' && el.className.includes('q2-others__toggle'))[0];
  assert.match(othersBtn.textContent, /^Why not/);
  await React.act(async () => {
    othersBtn.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.ok(getCards()[0].findAll((el) => el.className.includes?.('q2-why--other')).length > 0);

  await React.act(async () => {
    root.unmount();
  });
});

test('MockReviewClient supports combinable section/subject filters, palette jump past page 1, G shortcut, and URL persistence', async (t) => {
  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    Event: globalThis.Event,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  const {window, document, MiniEvent} = createMinimalDom();
  const historyCalls = [];
  window.location = {
    href: 'http://localhost/mock/review/00000000-0000-4000-8000-000000000001',
    pathname: '/mock/review/00000000-0000-4000-8000-000000000001',
    search: '',
    hash: '',
  };
  window.history = {
    replaceState(_state, _title, url) {
      historyCalls.push(url);
      const qIdx = url.indexOf('?');
      window.location.search = qIdx >= 0 ? url.slice(qIdx) : '';
    },
  };
  window.matchMedia = (q) => ({matches: q.includes('min-width: 960px')});
  document.querySelector = () => null;
  window.Element.prototype.closest = function closest(selector) {
    const tags = selector.split(',').map((s) => s.trim().toUpperCase());
    for (let cur = this; cur && cur.nodeType === 1; cur = cur.parentNode) {
      if (tags.includes(cur.tagName)) return cur;
    }
    return null;
  };

  globalThis.window = window;
  globalThis.document = document;
  globalThis.Node = window.Node;
  globalThis.Element = window.Element;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.Event = MiniEvent;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  t.after(() => {
    for (const [k, v] of Object.entries(prevGlobals)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });

  const {MockReviewClient} = loadTsxModule('components/student/MockReviewClient.tsx');
  const {LiveRegionProvider} = loadTsxModule('components/ui/LiveRegion.tsx');

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const items = make200MockItems();

  const actions = {
    toggleSavedItemAction: async () => ({ok: true, data: {saved: true}}),
    saveQuestionNoteAction: async (_itemId, text) => ({ok: true, data: {note: text || null}}),
    listBookmarkTagsAction: async () => ({ok: true, data: {tags: []}}),
    createBookmarkTagAction: async (label) => ({ok: true, data: {key: label, label, isPreset: false, count: 0}}),
    toggleSavedItemTagAction: async (_itemId, key) => ({ok: true, data: {tags: [key]}}),
  };

  await React.act(async () => {
    root.render(
      React.createElement(
        LiveRegionProvider,
        null,
        React.createElement(MockReviewClient, {
          sessionId: '00000000-0000-4000-8000-000000000001',
          items,
          preview: true,
          actions,
        }),
      ),
    );
  });

  const getCards = () =>
    container.findAll((el) => el.tagName === 'LI' && el.className.split(/\s+/).includes('mp-review-card'));

  // 1. Combine Wrong + Pharmacology filter -> 10 wrong Pharmacology items (indices 3, 7, ..., 39).
  const wrongChip = container.findAll((el) => el.tagName === 'BUTTON' && /Wrong\s*\(40\)/.test(el.textContent))[0];
  await React.act(async () => {
    wrongChip.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });

  const subjectSelect = container.findAll(
    (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Filter by subject',
  )[0];
  assert.ok(subjectSelect, 'Subject select must be rendered');
  await React.act(async () => {
    subjectSelect.value = 'Pharmacology';
    subjectSelect.dispatchEvent(new MiniEvent('change', {bubbles: true}));
  });

  assert.equal(getCards().length, 10, 'Wrong + Pharmacology must show exactly 10 cards');
  const ctaLink = container.findAll((el) => el.tagName === 'A' && el.className.includes('student-cta'))[0];
  assert.ok(ctaLink, 'Practice CTA link must be rendered');
  assert.equal(ctaLink.textContent.trim(), 'Practise 10 wrong Pharmacology questions');
  assert.match(ctaLink.getAttribute('href'), /scope=wrong/);
  assert.match(ctaLink.getAttribute('href'), /subject=Pharmacology/);
  assert.match(historyCalls.at(-1) ?? '', /filter=wrong&subject=Pharmacology/);

  // 2. Section filter scopes both card feed and palette.
  const clearBtn = container.findAll((el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Clear filters')[0];
  assert.ok(clearBtn, 'Clear filters button must appear when filters are active');
  await React.act(async () => {
    clearBtn.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.equal(getCards().length, 25, 'Clearing filters restores initial 25-card slice');

  const sectionSelect = container.findAll(
    (el) => el.tagName === 'SELECT' && el.getAttribute('aria-label') === 'Filter by section',
  )[0];
  await React.act(async () => {
    sectionSelect.value = '3';
    sectionSelect.dispatchEvent(new MiniEvent('change', {bubbles: true}));
  });
  const desktopRail = container.findAll((el) => el.tagName === 'ASIDE')[0];
  const sec4Tiles = desktopRail.findAll((el) => el.tagName === 'BUTTON' && el.className.includes('mp-review-palette__tile'));
  assert.equal(sec4Tiles.length, 40, 'Section 4 palette must scope to Section 4 (40 tiles)');
  assert.match(historyCalls.at(-1) ?? '', /section=4/);

  // 3. Direct jump to Q160 (itemIndex 159) expands slice and moves keyboard focus to Q160 card.
  const tile160 = sec4Tiles.find((btn) => btn.textContent.replace('*', '').trim() === '160');
  assert.ok(tile160, 'Tile 160 must exist in Section 4 palette');
  await React.act(async () => {
    tile160.dispatchEvent(new MiniEvent('click', {bubbles: true}));
  });
  assert.equal(getCards().length, 40, 'Jumping to Q160 in a 40-item section expands visible cards to 40');
  assert.match(document.activeElement.textContent, /Q160\b/, 'Keyboard focus must move to Q160 card');
  assert.match(historyCalls.at(-1) ?? '', /q=160/);

  // 4. Pressing G focuses the desktop jump input.
  const jumpInput = desktopRail.findAll((el) => el.tagName === 'INPUT')[0];
  assert.ok(jumpInput, 'Jump to Q# input must exist in desktop rail');
  const gEvent = new MiniEvent('keydown', {bubbles: true, cancelable: true});
  gEvent.key = 'g';
  await React.act(async () => {
    for (const fn of window._listeners.get('keydown') ?? []) fn(gEvent);
  });
  assert.equal(document.activeElement, jumpInput, 'Pressing G must focus the jump input');

  await React.act(async () => {
    root.unmount();
  });
});
