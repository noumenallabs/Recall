import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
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
const TRIM_MIGRATION = '202612270100_mock_review_trim_rationales.sql';

// ---------- 1. SQL Regression & 200-question Payload Benchmark (PGlite) ----------

test('traps.mock_review trims unselected distractor rationales and cuts 200-question JSONB payload by >=30%', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile(path.join(REPO_ROOT, 'postgres/bootstrap-roles.sql'), 'utf8'));
  const allMigrations = (await readdir(path.join(REPO_ROOT, 'postgres/migrations')))
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const trimIdx = allMigrations.indexOf(TRIM_MIGRATION);
  assert.notEqual(trimIdx, -1, `${TRIM_MIGRATION} must exist in postgres/migrations`);

  for (const file of allMigrations.slice(0, trimIdx)) {
    await db.exec(await readFile(path.join(REPO_ROOT, 'postgres/migrations', file), 'utf8'));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = []) => (await as(who, 'recall_web', `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const student = await newId('student');
  const concepts = [
    {conceptId: 'MED-bench-1', subject: 'Medicine', title: 'Benchmark Medicine', aliases: []},
    {conceptId: 'SUR-bench-1', subject: 'Surgery', title: 'Benchmark Surgery', aliases: []},
    {conceptId: 'PAT-bench-1', subject: 'Pathology', title: 'Benchmark Pathology', aliases: []},
    {conceptId: 'PHR-bench-1', subject: 'Pharmacology', title: 'Benchmark Pharmacology', aliases: []},
  ];
  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify(concepts)]);

  // Seed 240 published questions across 4 subjects so neet-pg gets a full 200-question mock.
  const questionIds = [];
  const versionIds = [];
  for (let i = 0; i < 240; i += 1) {
    const itemId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const concept = concepts[i % concepts.length];
    const answerIndex = i % 4;
    const options = [0, 1, 2, 3].map((optIdx) => ({
      text: `Option ${optIdx} clinical choice for Q${i + 1}`,
      rationale: `Detailed clinical explanation for question ${i + 1} option ${optIdx}: distinguishes the pathophysiology, diagnostic criteria, and first-line management from look-alike distractors.`,
    }));
    const body = {
      itemId: `${concept.conceptId}-q${i + 1}`,
      conceptId: concept.conceptId,
      title: `Benchmark Q${i + 1}`,
      stem: `A 45-year-old patient presents with classic finding #${i + 1}. What is the most likely diagnosis?`,
      options,
      answerIndex,
      anchors: [],
    };
    await db.query(
      "insert into gate.items (id, kind, tier, purpose) values ($1, 'question', 'C', 'normal')",
      [itemId],
    );
    await db.query(
      'insert into gate.versions (id, item_id, body) values ($1, $2, $3::jsonb)',
      [versionId, itemId, JSON.stringify(body)],
    );
    await db.query(
      "insert into traps.published (item_id, version_id, kind, concept_id, body) values ($1, $2, 'question', $3, $4::jsonb)",
      [itemId, versionId, concept.conceptId, JSON.stringify(body)],
    );
    questionIds.push(itemId);
    versionIds.push(versionId);
  }

  const mock = await call(student, 'traps.start_mock($1)', ['ini-cet']);
  assert.equal(mock.items.length, 200, 'ini-cet mock should have 200 items');

  // Map each mock item_index to its answerIndex so we create a realistic mix:
  // 0..19: Sure-wrong, 20..59: Unsure-wrong, 60..159: Correct, 160..199: Skipped
  const bodyByVersion = new Map();
  const vRows = (await db.query('select id, body from gate.versions where id = any($1::uuid[])', [versionIds])).rows;
  for (const r of vRows) bodyByVersion.set(r.id, r.body);

  for (let secIdx = 0; secIdx < mock.sections.length; secIdx += 1) {
    const sec = mock.sections[secIdx];
    const secAnswers = [];
    for (let idx = sec.startIndex; idx < sec.endIndex; idx += 1) {
      const item = mock.items[idx];
      const body = bodyByVersion.get(item.versionId);
      const key = body.answerIndex;
      if (idx < 20) {
        secAnswers.push({itemIndex: idx, selectedIndices: [(key + 1) % 4], confidence: 'sure', marked: idx % 2 === 0, visited: true, elapsedMs: 45_000});
      } else if (idx < 60) {
        secAnswers.push({itemIndex: idx, selectedIndices: [(key + 2) % 4], confidence: 'unsure', marked: false, visited: true, elapsedMs: 70_000});
      } else if (idx < 160) {
        secAnswers.push({itemIndex: idx, selectedIndices: [key], confidence: 'sure', marked: false, visited: true, elapsedMs: 35_000});
      } else {
        secAnswers.push({itemIndex: idx, selectedIndices: [], confidence: null, marked: idx % 5 === 0, visited: true, elapsedMs: 12_000});
      }
    }
    await call(student, 'traps.save_mock_answers($1::uuid, $2::jsonb)', [mock.sessionId, JSON.stringify(secAnswers)]);
    if (secIdx < mock.sections.length - 1) {
      await call(student, 'traps.advance_mock_section($1::uuid, $2)', [mock.sessionId, secIdx]);
    }
  }
  await call(student, 'traps.toggle_saved_item($1::uuid)', [mock.items[0].itemId]);
  await call(student, 'traps.save_question_note($1::uuid, $2)', [mock.items[0].itemId, 'Remember key triad']);
  await call(student, 'traps.submit_mock($1::uuid)', [mock.sessionId]);

  const beforeBytes = Number(
    (await as(student, 'recall_web', 'select octet_length(traps.mock_review($1::uuid)::text) as bytes', [mock.sessionId])).rows[0].bytes,
  );
  const beforeReview = await call(student, 'traps.mock_review($1::uuid)', [mock.sessionId]);

  // Apply the rationale-trimming migration and any later migrations.
  for (const file of allMigrations.slice(trimIdx)) {
    await db.exec(await readFile(path.join(REPO_ROOT, 'postgres/migrations', file), 'utf8'));
  }

  const afterBytes = Number(
    (await as(student, 'recall_web', 'select octet_length(traps.mock_review($1::uuid)::text) as bytes', [mock.sessionId])).rows[0].bytes,
  );
  const afterReview = await call(student, 'traps.mock_review($1::uuid)', [mock.sessionId]);

  const reductionPct = ((beforeBytes - afterBytes) / beforeBytes) * 100;
  t.diagnostic(
    `200-question mock_review JSONB payload: before=${beforeBytes} bytes, after=${afterBytes} bytes, reduction=${reductionPct.toFixed(1)}%`,
  );
  assert.ok(
    reductionPct >= 30,
    `Expected >=30% JSONB payload reduction, got ${reductionPct.toFixed(1)}% (before=${beforeBytes}, after=${afterBytes})`,
  );

  // Ordering and metadata stay identical.
  assert.equal(afterReview.length, 200);
  assert.deepEqual(
    afterReview.map((r) => r.itemIndex),
    beforeReview.map((r) => r.itemIndex),
    'Row ordering (Sure misses first, then Wrong, then itemIndex) must be preserved',
  );
  assert.equal(afterReview[0].outcome, 'wrong');
  assert.equal(afterReview[0].confidence, 'sure');
  assert.equal(afterReview[0].saved, true);
  assert.equal(afterReview[0].note, 'Remember key triad');

  // Every key or selected option keeps exact rationale; every unselected distractor has rationale: null.
  let keptCount = 0;
  let nulledCount = 0;
  for (let i = 0; i < afterReview.length; i += 1) {
    const beforeItem = beforeReview[i];
    const afterItem = afterReview[i];
    assert.equal(afterItem.options.length, 4);
    for (let optIdx = 0; optIdx < 4; optIdx += 1) {
      const keep = afterItem.answerIndices.includes(optIdx) || afterItem.selectedIndices.includes(optIdx);
      assert.equal(afterItem.options[optIdx].text, beforeItem.options[optIdx].text);
      if (keep) {
        assert.equal(afterItem.options[optIdx].rationale, beforeItem.options[optIdx].rationale);
        assert.ok(typeof afterItem.options[optIdx].rationale === 'string' && afterItem.options[optIdx].rationale.length > 0);
        keptCount += 1;
      } else {
        assert.equal(afterItem.options[optIdx].rationale, null);
        nulledCount += 1;
      }
    }
  }
  // 60 wrong (2 kept each = 120) + 100 correct (1 kept each = 100) + 40 skipped (1 kept each = 40) = 260 kept, 540 nulled
  assert.equal(keptCount, 260);
  assert.equal(nulledCount, 540);
});

// ---------- 2. Minimal DOM + SWC TSX Loader for React 19 Component Tests ----------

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
        rationale: opt === key || picked.includes(opt) ? `Rationale ${opt} for Q${i + 1}` : null,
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
  const firstDetails = container.findAll((el) => el.tagName === 'DETAILS')[0];
  assert.ok(firstDetails, 'Summary disclosure must be present');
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

  await React.act(async () => {
    root.unmount();
  });
});
