import {readFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {transformSync} from 'next/dist/build/swc/index.js';

const REPO_ROOT = path.resolve(new URL('..', import.meta.url).pathname);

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
      this._value = '';
      this._defaultValue = '';
      this._valueDirty = false;
      this.disabled = false;
      this.open = false;
      this.selected = false;
      this.defaultSelected = false;
      this.oninput = null;
      this.onchange = null;
    }
    get value() {
      return this._value;
    }
    set value(v) {
      this._value = String(v);
      this._valueDirty = true;
    }
    get defaultValue() {
      return this._defaultValue;
    }
    set defaultValue(v) {
      this._defaultValue = String(v);
      if (!this._valueDirty) {
        this._value = this._defaultValue;
      }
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
    closest(selector) {
      const classes = selector
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.startsWith('.'))
        .map((s) => s.slice(1));
      for (let cur = this; cur && cur.nodeType === 1; cur = cur.parentNode) {
        const list = cur.className.split(/\s+/);
        if (classes.some((c) => list.includes(c))) return cur;
      }
      return null;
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
      this.oninput = null;
      this.onchange = null;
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
    requestAnimationFrame(cb) {
      cb(0);
      return 1;
    },
    cancelAnimationFrame() {},
    setTimeout,
    clearTimeout,
    queueMicrotask,
  };
  document.defaultView = window;
  return {window, document, MiniEvent};
}

function setupDom(t) {
  const prevGlobals = {
    window: globalThis.window,
    document: globalThis.document,
    Node: globalThis.Node,
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    Event: globalThis.Event,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT,
  };
  const {window, document, MiniEvent} = createMinimalDom();
  globalThis.window = window;
  globalThis.document = document;
  globalThis.Node = window.Node;
  globalThis.Element = window.Element;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.Event = MiniEvent;
  globalThis.requestAnimationFrame = window.requestAnimationFrame;
  globalThis.cancelAnimationFrame = window.cancelAnimationFrame;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;

  t.after(() => {
    for (const [k, v] of Object.entries(prevGlobals)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });
  return {window, document, MiniEvent};
}

function loadTsxModule(relPath, overrides = {}) {
  const nodeRequire = createRequire(import.meta.url);
  const cache = new Map();

  function resolveFile(fromDir, spec) {
    const base = path.resolve(fromDir, spec);
    for (const candidate of [
      base,
      `${base}.tsx`,
      `${base}.ts`,
      `${base}.mjs`,
      `${base}.js`,
      path.join(base, 'index.tsx'),
      path.join(base, 'index.ts'),
    ]) {
      if (existsSync(candidate)) return candidate;
    }
    return null;
  }

  function load(absPath) {
    const rel = path.relative(REPO_ROOT, absPath);
    if (overrides[rel]) return overrides[rel];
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
      if (spec === 'server-only') {
        return {};
      }
      if (spec === 'next/link') {
        return {
          __esModule: true,
          default: function Link({href, children, ...rest}) {
            return React.createElement('a', {href, ...rest}, children);
          },
        };
      }
      if (spec === 'next/navigation') {
        return {
          useRouter: () => ({push() {}, replace() {}, prefetch() {}}),
          usePathname: () => '/mock/review',
          useSearchParams: () => new URLSearchParams(),
        };
      }
      if (spec.startsWith('.')) {
        const resolved = resolveFile(dir, spec);
        if (resolved) return load(resolved);
      }
      return nodeRequire(spec);
    };
    const fn = vm.runInThisContext(
      `(function(exports, require, module, __filename, __dirname){${code}\n})`,
      {filename: absPath},
    );
    fn(mod.exports, localRequire, mod, absPath, dir);
    return mod.exports;
  }

  return load(path.resolve(REPO_ROOT, relPath));
}

function setTextareaValue(textarea, value, MiniEvent) {
  const proto = Object.getPrototypeOf(textarea);
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc?.set) desc.set.call(textarea, value);
  else textarea._value = value;
  textarea.dispatchEvent(new MiniEvent('input', {bubbles: true}));
  textarea.dispatchEvent(new MiniEvent('change', {bubbles: true}));
}

function click(el, MiniEvent) {
  const event = new MiniEvent('click', {bubbles: true, cancelable: true});
  el.dispatchEvent(event);
}

test('QuestionNoteEditor append mode merges against live draft, handles truncation/full/empty, and stays idempotent in StrictMode', async (t) => {
  const {document, MiniEvent} = setupDom(t);
  const {createRoot} = await import('react-dom/client');
  const announcements = {polite: [], assertive: []};
  const liveRegionOverride = {
    useAnnouncer: () => ({
      announcePolite: (msg) => announcements.polite.push(msg),
      announceAssertive: (msg) => announcements.assertive.push(msg),
    }),
  };

  const {QuestionNoteEditor, MAX_QUESTION_NOTE_LENGTH} = loadTsxModule(
    'components/student/QuestionNoteEditor.tsx',
    {'components/ui/LiveRegion.tsx': liveRegionOverride},
  );

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  const draftChanges = [];
  const renderEditor = async (props) => {
    await React.act(async () => {
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(QuestionNoteEditor, {
            note: 'Saved line',
            onSave: () => true,
            onDraftChange: (d) => draftChanges.push(d),
            ...props,
          }),
        ),
      );
    });
  };

  try {
    // 1. Initial render with saved note; user types unsaved edits.
    await renderEditor({appendRequest: null});
    const textarea = container.findAll((el) => el.tagName === 'TEXTAREA')[0];
    assert.equal(textarea.value, 'Saved line');

    await React.act(async () => {
      setTextareaValue(textarea, 'Saved line + unsaved edit', MiniEvent);
    });
    assert.equal(textarea.value, 'Saved line + unsaved edit');

    // 2. Append mode merges onto a new line after live draft (and runs only once under StrictMode).
    await renderEditor({appendRequest: {id: 1, mode: 'append', text: 'Key clinical clue'}});
    assert.equal(textarea.value, 'Saved line + unsaved edit\nKey clinical clue');
    assert.equal(draftChanges[draftChanges.length - 1], 'Saved line + unsaved edit\nKey clinical clue');
    assert.equal(document.activeElement, textarea);
    const statusEl = container.findAll((el) => el.getAttribute('role') === 'status')[0];
    assert.equal(statusEl.textContent, 'Added to note draft.');
    assert.deepEqual(announcements.polite, ['Added to note draft.']);

    // 3. Whitespace-only snippet ('empty') is a no-op.
    const draftChangesBeforeEmpty = draftChanges.length;
    await renderEditor({appendRequest: {id: 2, mode: 'append', text: '   \n\t  '}});
    assert.equal(textarea.value, 'Saved line + unsaved edit\nKey clinical clue');
    assert.equal(draftChanges.length, draftChangesBeforeEmpty);
    assert.equal(announcements.polite.length, 1);

    // 4. Truncation near MAX_QUESTION_NOTE_LENGTH preserves existing draft and trims only the snippet.
    const nearLimit = 'x'.repeat(MAX_QUESTION_NOTE_LENGTH - 5);
    await React.act(async () => {
      setTextareaValue(textarea, nearLimit, MiniEvent);
    });
    await renderEditor({appendRequest: {id: 3, mode: 'append', text: '1234567890'}});
    assert.equal(textarea.value, `${nearLimit}\n1234`);
    assert.equal(textarea.value.length, MAX_QUESTION_NOTE_LENGTH);
    const truncatedStatus = container.findAll((el) => el.getAttribute('role') === 'status')[0];
    assert.equal(
      truncatedStatus.textContent,
      `Added to note draft (trimmed to ${MAX_QUESTION_NOTE_LENGTH} characters).`,
    );
    assert.equal(
      announcements.polite[announcements.polite.length - 1],
      `Added to note draft (trimmed to ${MAX_QUESTION_NOTE_LENGTH} characters).`,
    );

    // 5. Full limit ('full') leaves existing draft untouched and reports character limit.
    const draftChangesBeforeFull = draftChanges.length;
    await renderEditor({appendRequest: {id: 4, mode: 'append', text: 'Extra snippet'}});
    assert.equal(textarea.value, `${nearLimit}\n1234`);
    assert.equal(draftChanges.length, draftChangesBeforeFull);
    const fullStatus = container.findAll((el) => el.getAttribute('role') === 'status')[0];
    assert.equal(fullStatus.textContent, `Note is at the ${MAX_QUESTION_NOTE_LENGTH}-character limit.`);
    assert.equal(
      announcements.polite[announcements.polite.length - 1],
      `Note is at the ${MAX_QUESTION_NOTE_LENGTH}-character limit.`,
    );

    // 6. Default mode (omitted) preserves backwards-compatible 'replace' behavior without extra announcePolite.
    const politeCountBeforeReplace = announcements.polite.length;
    await renderEditor({appendRequest: {id: 5, text: 'Replaced draft', message: 'Replaced via parent.'}});
    assert.equal(textarea.value, 'Replaced draft');
    assert.equal(draftChanges[draftChanges.length - 1], 'Replaced draft');
    const replaceStatus = container.findAll((el) => el.getAttribute('role') === 'status')[0];
    assert.equal(replaceStatus.textContent, 'Replaced via parent.');
    assert.equal(announcements.polite.length, politeCountBeforeReplace);
  } finally {
    await React.act(async () => {
      root.unmount();
    });
  }
});

test('MockReviewCard appends when editor is open and surfaces/recovers closed-editor save failures', async (t) => {
  const {document, MiniEvent} = setupDom(t);
  const {createRoot} = await import('react-dom/client');
  const announcements = {polite: [], assertive: []};
  let latestStemAddToNote = null;

  const liveRegionOverride = {
    useAnnouncer: () => ({
      announcePolite: (msg) => announcements.polite.push(msg),
      announceAssertive: (msg) => announcements.assertive.push(msg),
    }),
  };
  const highlightableStemOverride = {
    HighlightableStem: function StubHighlightableStem({stem, variant, onAddToNote}) {
      if (variant !== 'rationale') {
        latestStemAddToNote = onAddToNote;
      }
      return React.createElement('span', {className: 'stub-stem'}, stem);
    },
  };

  const {MockReviewCard} = loadTsxModule('components/student/MockReviewClient.tsx', {
    'components/ui/LiveRegion.tsx': liveRegionOverride,
    'components/student/HighlightableStem.tsx': highlightableStemOverride,
  });

  const item = {
    itemId: '00000000-0000-4000-8000-000000000010',
    versionId: '00000000-0000-4000-8000-000000000011',
    itemIndex: 0,
    sectionIndex: 0,
    subject: 'Medicine',
    title: 'Pericarditis',
    stem: 'Pleuritic chest pain relieved by leaning forward.',
    options: [
      {text: 'Pericarditis', rationale: 'Diffuse ST elevation.'},
      {text: 'MI', rationale: 'Localized ST changes.'},
    ],
    answerIndices: [0],
    selectedIndices: [0],
    outcome: 'correct',
    marked: false,
    saved: false,
    note: 'Existing saved note',
    tags: [],
  };

  const saveCalls = [];
  let nextSaveResult = {ok: false, message: 'Could not save note right now.'};

  const actions = {
    toggleSavedItemAction: async () => ({ok: true, data: {saved: true}}),
    saveQuestionNoteAction: async (itemId, text) => {
      saveCalls.push({itemId, text});
      return typeof nextSaveResult === 'function' ? nextSaveResult(itemId, text) : nextSaveResult;
    },
  };

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  try {
    await React.act(async () => {
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(MockReviewCard, {
            item,
            position: 0,
            edits: new Map(),
            registerCard: () => {},
            actions,
            preview: false,
          }),
        ),
      );
    });

    assert.equal(typeof latestStemAddToNote, 'function');

    // --- A. Closed-editor save failure surfaces role="alert", announces assertively, and allows direct Retry save ---
    await React.act(async () => {
      latestStemAddToNote('Leaning forward relieves pain');
    });

    assert.equal(saveCalls.length, 1);
    assert.equal(saveCalls[0].text, 'Existing saved note\nLeaning forward relieves pain');
    const alertsAfterFail = container.findAll((el) => el.getAttribute('role') === 'alert');
    assert.equal(alertsAfterFail.length, 1);
    assert.equal(alertsAfterFail[0].textContent, 'Could not save note right now.');
    assert.deepEqual(announcements.assertive, ['Could not save note right now.']);

    const retryBtn = container.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent === 'Retry save',
    )[0];
    assert.ok(retryBtn, 'Retry save button should render on closed-editor save failure');

    nextSaveResult = (_id, text) => ({ok: true, data: {note: text}});
    await React.act(async () => {
      click(retryBtn, MiniEvent);
    });

    assert.equal(saveCalls.length, 2);
    assert.equal(saveCalls[1].text, 'Existing saved note\nLeaning forward relieves pain');
    assert.equal(container.findAll((el) => el.getAttribute('role') === 'alert').length, 0);
    const noticeAfterRetry = container.findAll((el) => el.getAttribute('role') === 'status')[0];
    assert.equal(noticeAfterRetry.textContent, 'Added to note.');
    assert.equal(announcements.polite[announcements.polite.length - 1], 'Added to note.');

    // --- B. Second closed-editor failure -> Open editor preserves unsaved merged note and clears stale error ---
    nextSaveResult = {ok: false, message: 'Server unavailable.'};
    await React.act(async () => {
      latestStemAddToNote('Diffuse ST elevation');
    });
    assert.equal(announcements.assertive[announcements.assertive.length - 1], 'Server unavailable.');
    const openEditorBtn = container.findAll(
      (el) => el.tagName === 'BUTTON' && el.textContent === 'Open editor',
    )[0];
    assert.ok(openEditorBtn, 'Open editor button should render on closed-editor save failure');

    await React.act(async () => {
      click(openEditorBtn, MiniEvent);
    });

    const textarea = container.findAll((el) => el.tagName === 'TEXTAREA')[0];
    assert.ok(textarea, 'QuestionNoteEditor should be open');
    assert.equal(
      textarea.value,
      'Existing saved note\nLeaning forward relieves pain\nDiffuse ST elevation',
    );
    assert.equal(container.findAll((el) => el.getAttribute('role') === 'alert').length, 0);

    // --- C. While editor is open, highlighting text appends to live draft instead of overwriting ---
    const politeBeforeOpenAppend = announcements.polite.length;
    await React.act(async () => {
      setTextareaValue(textarea, `${textarea.value} + custom edit`, MiniEvent);
    });
    await React.act(async () => {
      latestStemAddToNote('PR depression');
    });
    assert.equal(
      textarea.value,
      'Existing saved note\nLeaning forward relieves pain\nDiffuse ST elevation + custom edit\nPR depression',
    );
    // Announced exactly once by QuestionNoteEditor (not duplicated by MockReviewClient).
    assert.equal(announcements.polite.length, politeBeforeOpenAppend + 1);
    assert.equal(announcements.polite[announcements.polite.length - 1], 'Added to note draft.');

    // --- D. Toggling the note editor clears stale closed-editor errors/notices ---
    const noteToggleBtn = container.findAll(
      (el) => el.tagName === 'BUTTON' && el.className.includes('mp-note-btn'),
    )[0];
    assert.ok(noteToggleBtn);
    await React.act(async () => {
      click(noteToggleBtn, MiniEvent);
    });
    assert.equal(container.findAll((el) => el.tagName === 'TEXTAREA').length, 0);
    assert.equal(container.findAll((el) => el.getAttribute('role') === 'alert').length, 0);
  } finally {
    await React.act(async () => {
      root.unmount();
    });
  }
});
