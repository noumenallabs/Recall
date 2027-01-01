import {PGlite} from '@electric-sql/pglite';
import {readdir, readFile} from 'node:fs/promises';
import {existsSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {createRoot} from 'react-dom/client';
import {transformSync} from 'next/dist/build/swc/index.js';

const REPO_ROOT = path.resolve(new URL('..', import.meta.url).pathname);

// ---------- 1. SQL contract test: traps.mock_review ----------

const CONCEPT = {conceptId: 'PHR-mr-1', subject: 'Pharmacology', title: 'Loop diuretics & ototoxicity', aliases: []};

const Q1_ANCHORS = [
  {label: 'Insecure HTTP link', url: 'http://example.com/http'},
  {label: 'JS link', url: 'javascript:alert(1)'},
  {label: 'Missing URL'},
  ...Array.from({length: 9}, (_, i) => ({
    label: `Clinical Reference ${i + 1}`,
    url: `https://example.org/ref-${i + 1}`,
  })),
];

const ENTRIES = [
  {
    kind: 'note',
    tier: 'C',
    body: {itemId: 'N-PHR-mr-1', conceptId: CONCEPT.conceptId, title: CONCEPT.title, core: 'Core.', trap: 'Trap.', anchors: []},
  },
  {
    kind: 'question',
    tier: 'C',
    body: {
      itemId: 'PHR-mr-1-q1',
      conceptId: CONCEPT.conceptId,
      title: 'Loop diuretics mechanism',
      stem: 'A 58-year-old patient develops reversible sensorineural hearing loss after high-dose furosemide. Which mechanism explains this?',
      options: [
        {text: 'Option A', rationale: 'Why not A.'},
        {text: 'Option B', rationale: 'Why B.'},
        {text: 'Option C', rationale: 'Why not C.'},
        {text: 'Option D', rationale: 'Why not D.'},
      ],
      answerIndex: 1,
      anchors: Q1_ANCHORS,
    },
  },
  {
    kind: 'question',
    tier: 'C',
    body: {
      itemId: 'PHR-mr-1-q2',
      conceptId: CONCEPT.conceptId,
      title: 'Low-sample question',
      stem: 'Second question with fewer than 50 attempts and no public source links.',
      options: [
        {text: 'Choice 0', rationale: 'Rationale 0.'},
        {text: 'Choice 1', rationale: 'Rationale 1.'},
        {text: 'Choice 2', rationale: 'Rationale 2.'},
        {text: 'Choice 3', rationale: 'Rationale 3.'},
      ],
      answerIndex: 0,
      anchors: [],
    },
  },
];

test('SQL: traps.mock_review returns optionShares (>= 50 attempts), capped HTTPS sources, reviewBasis, and reviewedAt', async (t) => {
  const db = new PGlite();
  t.after(async () => {
    await db.close();
  });

  await db.exec(await readFile(path.join(REPO_ROOT, 'postgres/bootstrap-roles.sql'), 'utf8'));
  const migDir = path.join(REPO_ROOT, 'postgres/migrations');
  for (const file of (await readdir(migDir)).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(path.join(migDir, file), 'utf8'));
  }

  const as = (who, role, sql, args = []) =>
    db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({sub: who})]);
      return tx.query(sql, args);
    });
  const call = async (who, expr, args = [], role = 'recall_web') =>
    (await as(who, role, `select ${expr} as r`, args)).rows[0].r;
  const newId = async (role) => {
    const id = crypto.randomUUID();
    await db.query('insert into gate.members (user_id, role, credential_verified_at) values ($1, $2, now())', [id, role]);
    return id;
  };

  const agent = await newId('agent_service');
  const rev1 = await newId('reviewer');
  const rev2 = await newId('reviewer');
  const lead = await newId('lead_reviewer');
  const student = await newId('student');

  await as(agent, 'recall_agent', 'select traps.upsert_concepts($1::jsonb)', [JSON.stringify([CONCEPT])]);
  await as(agent, 'recall_agent', 'select * from study_api.import_draft_packet($1, $2::jsonb)', ['mr-shares-fixture', JSON.stringify(ENTRIES)]);
  const entries = (await db.query('select item_id, version_id from gate.draft_packet_entries')).rows;
  const versions = entries.map((r) => r.version_id);
  for (const v of versions) {
    for (const r of [rev1, rev2]) {
      await as(r, 'recall_web', 'select study_api.submit_review($1, $2, $3, array[true,true,true], 14)', [v, 'approve', 'Clinician approved']);
    }
    await as(lead, 'recall_lead', 'select study_api.attest_rights($1, $2)', [v, 'Rights verified']);
  }
  await as(lead, 'recall_lead', 'select study_api.release($1::uuid[])', [versions]);

  const publishedQs = (await db.query("select item_id, version_id, body->>'title' as title from traps.published where kind = 'question'")).rows;
  const q1 = publishedQs.find((q) => q.title === 'Loop diuretics mechanism');
  const q2 = publishedQs.find((q) => q.title === 'Low-sample question');
  assert.ok(q1 && q2);

  // Seed option shares: q1 >= 50 attempts (omitting option 3), q2 < 50 attempts.
  await db.query(
    `insert into traps.option_share_totals (version_id, attempts, correct_picks)
     values ($1, 120, 66), ($2, 49, 25)`,
    [q1.version_id, q2.version_id],
  );
  await db.query(
    `insert into traps.option_shares (version_id, option_index, picks, attempts, correct_picks)
     values
       ($1, 0, 12, 0, 0),
       ($1, 1, 66, 0, 0),
       ($1, 2, 42, 0, 0),
       ($2, 0, 25, 0, 0),
       ($2, 1, 24, 0, 0)`,
    [q1.version_id, q2.version_id],
  );

  // Start and submit a 2-question mock session.
  const mock = await call(student, 'traps.start_mock($1, $2::jsonb)', [
    'neet-pg',
    JSON.stringify({subjects: null, sources: ['all'], difficulty: 'any', count: 2, durationMinutes: 10}),
  ]);
  assert.equal(mock.items.length, 2);
  await call(student, 'traps.save_mock_answer($1::uuid, $2, $3::int[], $4, $5, $6)', [
    mock.sessionId,
    0,
    [2],
    'sure',
    false,
    true,
  ]);
  await call(student, 'traps.submit_mock($1::uuid)', [mock.sessionId]);

  const review = await call(student, 'traps.mock_review($1::uuid)', [mock.sessionId]);
  assert.equal(review.length, 2);

  const r1 = review.find((it) => it.itemId === q1.item_id);
  const r2 = review.find((it) => it.itemId === q2.item_id);
  assert.ok(r1 && r2);

  // q1 assertions: optionShares populated, sources filtered to https:// and capped at 8, reviewBasis + reviewedAt present.
  assert.deepEqual(r1.optionShares, {
    attempts: 120,
    correctPct: 55,
    shares: [
      {optionIndex: 0, picks: 12, pct: 10},
      {optionIndex: 1, picks: 66, pct: 55},
      {optionIndex: 2, picks: 42, pct: 35},
    ],
  });
  assert.equal(r1.sources.length, 8);
  assert.deepEqual(
    r1.sources,
    Array.from({length: 8}, (_, i) => ({
      label: `Clinical Reference ${i + 1}`,
      url: `https://example.org/ref-${i + 1}`,
    })),
  );
  assert.equal(r1.reviewBasis, 'clinician');
  assert.ok(typeof r1.reviewedAt === 'string' && !Number.isNaN(Date.parse(r1.reviewedAt)));

  // q2 assertions: optionShares is null (< 50 attempts), sources is empty array, reviewBasis + reviewedAt present.
  assert.equal(r2.optionShares, null);
  assert.deepEqual(r2.sources, []);
  assert.equal(r2.reviewBasis, 'clinician');
  assert.ok(typeof r2.reviewedAt === 'string' && !Number.isNaN(Date.parse(r2.reviewedAt)));
});

// ---------- 2. Unit test: lib/traps.ts sanitizeSources & mockReview ----------

function loadTrapsModule(rpcRows) {
  const nodeRequire = createRequire(import.meta.url);
  const absPath = path.join(REPO_ROOT, 'lib/traps.ts');
  const source = readFileSync(absPath, 'utf8');
  const {code} = transformSync(source, {
    filename: absPath,
    jsc: {parser: {syntax: 'typescript'}, target: 'es2022'},
    module: {type: 'commonjs'},
  });
  const mod = {exports: {}};
  const localRequire = (spec) => {
    if (spec === 'server-only') return {};
    if (spec === 'react') return {cache: (fn) => fn};
    if (spec === './session') {
      return {
        asVerifiedOnce: async () => ({rows: [{r: rpcRows}]}),
        asVerifiedOnceBatch: async () => [],
        asVerifiedPipelined: async () => ({rows: [{r: rpcRows}]}),
        asVerifiedPipelinedBatch: async () => [],
        authConfig: () => ({}),
        errorCode: () => null,
        verifiedSession: async () => null,
      };
    }
    return nodeRequire(spec);
  };
  const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname) {\n${code}\n})`, {filename: absPath});
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

test('lib/traps.ts sanitizeSources and mockReview strip non-HTTPS, credentialed, and overlong URLs', async () => {
  const longLabel = 'L'.repeat(200);
  const overlongUrl = `https://example.org/${'a'.repeat(990)}`;
  const rawSources = [
    {label: '  Goodman & Gilman  ', url: 'https://accessmedicine.mhmedical.com/book'},
    {label: '   ', url: 'https://pubmed.ncbi.nlm.nih.gov/12345/'},
    {label: longLabel, url: 'https://who.int/guidelines'},
    {label: 'HTTP rejected', url: 'http://example.org/insecure'},
    {label: 'JS rejected', url: 'javascript:alert(1)'},
    {label: 'Credentialed rejected', url: 'https://user:pass@example.org/secret'},
    {label: 'Username only rejected', url: 'https://user@example.org/secret'},
    {label: 'Overlong rejected', url: overlongUrl},
    {label: 'Malformed', url: 'not a url'},
    {label: 'Missing URL'},
  ];

  const traps = loadTrapsModule([
    {
      itemIndex: 0,
      itemId: 'item-1',
      versionId: 'ver-1',
      sectionIndex: 0,
      title: 'Test',
      subject: 'Pharmacology',
      stem: 'Stem',
      options: [{text: 'A', rationale: 'R'}],
      selectedIndices: [0],
      answerIndices: [0],
      confidence: 'sure',
      marked: false,
      outcome: 'correct',
      sources: rawSources,
      optionShares: {attempts: 120, correctPct: 60, shares: [{optionIndex: 0, picks: 72, pct: 60}]},
      reviewBasis: 'clinician',
      reviewedAt: '2026-12-14T00:00:00Z',
    },
    {
      itemIndex: 1,
      itemId: 'item-2',
      versionId: 'ver-2',
      sectionIndex: 0,
      title: 'Test 2',
      subject: 'Medicine',
      stem: 'Stem 2',
      options: [{text: 'A', rationale: 'R'}],
      selectedIndices: [],
      answerIndices: [0],
      confidence: null,
      marked: false,
      outcome: 'skipped',
      sources: undefined,
      optionShares: null,
      reviewBasis: null,
      reviewedAt: null,
    },
  ]);

  assert.deepEqual(traps.sanitizeSources(null), []);
  assert.deepEqual(traps.sanitizeSources(undefined), []);

  const items = await traps.mockReview('00000000-0000-4000-8000-000000000001');
  assert.equal(items.length, 2);
  assert.deepEqual(items[0].sources, [
    {label: 'Goodman & Gilman', url: 'https://accessmedicine.mhmedical.com/book'},
    {label: 'pubmed.ncbi.nlm.nih.gov', url: 'https://pubmed.ncbi.nlm.nih.gov/12345/'},
    {label: 'L'.repeat(160), url: 'https://who.int/guidelines'},
  ]);
  assert.deepEqual(items[1].sources, []);
});

// ---------- 3. React component test: ShareBar & SourcesList in MockReviewClient ----------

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
    preventDefault() { this.defaultPrevented = true; }
    stopPropagation() { this._stopped = true; }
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
    get firstChild() { return this.childNodes[0] ?? null; }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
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
      if (idx !== -1) { this.childNodes.splice(idx, 1); child.parentNode = null; }
      return child;
    }
    addEventListener(type, fn) {
      let set = this._listeners.get(type);
      if (!set) { set = new Set(); this._listeners.set(type, set); }
      set.add(fn);
    }
    removeEventListener(type, fn) { this._listeners.get(type)?.delete(fn); }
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
    constructor(text, ownerDocument) { super(3, '#text', ownerDocument); this.nodeValue = String(text); }
    get textContent() { return this.nodeValue; }
    set textContent(v) { this.nodeValue = String(v); }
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
    get options() { return this.findAll((el) => el.tagName === 'OPTION'); }
    get className() { return this.attributes.get('class') ?? ''; }
    set className(v) { this.attributes.set('class', String(v)); }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; if (v !== '') this.appendChild(new MiniText(v, this.ownerDocument)); }
    setAttribute(k, v) { this.attributes.set(k, String(v)); if (k === 'open') this.open = true; if (k === 'disabled') this.disabled = true; }
    removeAttribute(k) { this.attributes.delete(k); if (k === 'open') this.open = false; if (k === 'disabled') this.disabled = false; }
    getAttribute(k) { return this.attributes.has(k) ? this.attributes.get(k) : null; }
    hasAttribute(k) { return this.attributes.has(k); }
    focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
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
    createElement(tag) { return new MiniElement(tag, this); }
    createElementNS(_ns, tag) { return new MiniElement(tag, this); }
    createTextNode(text) { return new MiniText(text, this); }
    createComment(text) { return new MiniNode(8, '#comment', this); }
    createDocumentFragment() { return new MiniNode(11, '#document-fragment', this); }
  }
  const document = new MiniDocument();
  const listeners = new Map();
  const window = {
    document,
    Node: MiniNode,
    Element: MiniElement,
    HTMLElement: MiniElement,
    HTMLIFrameElement: class HTMLIFrameElement extends MiniElement {},
    Event: MiniEvent,
    location: {href: 'http://localhost/mock/review/s1', pathname: '/mock/review/s1', search: '', hash: ''},
    history: {replaceState() {}, pushState() {}},
    localStorage: {getItem: () => null, setItem() {}, removeItem() {}},
    matchMedia: () => ({matches: false, addEventListener() {}, removeEventListener() {}}),
    addEventListener(type, fn) {
      let set = listeners.get(type);
      if (!set) { set = new Set(); listeners.set(type, set); }
      set.add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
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
        return {__esModule: true, default: ({href, children, ...rest}) => React.createElement('a', {href, ...rest}, children), useLinkStatus: () => ({pending: false})};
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

test('MockReviewClient renders ShareBar (>= 50 attempts with 0% fallback), hides below 50, and renders SourcesList with fallback copy', async (t) => {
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

  const {MockReviewClient} = loadTsxModule('components/student/MockReviewClient.tsx');
  const {LiveRegionProvider} = loadTsxModule('components/ui/LiveRegion.tsx');

  const items = [
    {
      itemIndex: 0,
      itemId: 'item-a',
      versionId: 'ver-a',
      sectionIndex: 0,
      title: 'Loop diuretics',
      subject: 'Pharmacology',
      stem: 'Stem A',
      options: [
        {text: 'Opt A', rationale: 'Why not A'},
        {text: 'Opt B', rationale: 'Why B'},
        {text: 'Opt C', rationale: 'Why not C'},
        {text: 'Opt D', rationale: 'Why not D'},
      ],
      selectedIndices: [2],
      answerIndices: [1],
      confidence: 'sure',
      marked: false,
      outcome: 'wrong',
      optionShares: {
        attempts: 1240,
        correctPct: 54,
        shares: [
          {optionIndex: 0, picks: 136, pct: 11},
          {optionIndex: 1, picks: 670, pct: 54},
          {optionIndex: 2, picks: 434, pct: 35},
          // optionIndex 3 intentionally omitted -> must default to 0%
        ],
      },
      sources: [
        {label: "Goodman & Gilman's", url: 'https://example.org/gg'},
        {label: "Harrison's", url: 'https://example.org/harrison'},
      ],
      reviewBasis: 'clinician',
      reviewedAt: '2026-12-14T00:00:00Z',
    },
    {
      itemIndex: 1,
      itemId: 'item-b',
      versionId: 'ver-b',
      sectionIndex: 0,
      title: 'Below threshold',
      subject: 'Medicine',
      stem: 'Stem B',
      options: [
        {text: 'B0', rationale: 'R0'},
        {text: 'B1', rationale: 'R1'},
      ],
      selectedIndices: [0],
      answerIndices: [0],
      confidence: 'unsure',
      marked: false,
      outcome: 'correct',
      optionShares: {
        attempts: 49,
        correctPct: 51,
        shares: [
          {optionIndex: 0, picks: 25, pct: 51},
          {optionIndex: 1, picks: 24, pct: 49},
        ],
      },
      sources: [],
      reviewBasis: 'ai',
      reviewedAt: null,
    },
    {
      itemIndex: 2,
      itemId: 'item-c',
      versionId: 'ver-c',
      sectionIndex: 0,
      title: 'Null shares',
      subject: 'Surgery',
      stem: 'Stem C',
      options: [
        {text: 'C0', rationale: 'R0'},
        {text: 'C1', rationale: 'R1'},
      ],
      selectedIndices: [],
      answerIndices: [1],
      confidence: null,
      marked: false,
      outcome: 'skipped',
      optionShares: null,
      sources: undefined,
      reviewBasis: null,
      reviewedAt: null,
    },
  ];

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await React.act(async () => {
    root.render(
      React.createElement(
        LiveRegionProvider,
        null,
        React.createElement(MockReviewClient, {
          sessionId: '00000000-0000-4000-8000-000000000001',
          items,
          initialFilter: 'all',
          preview: true,
        }),
      ),
    );
  });

  const cards = container.findAll((el) => el.tagName === 'LI' && el.className.includes('mp-review-card'));
  assert.equal(cards.length, 3);

  // Card 0: >= 50 attempts -> 4 ShareBars (including 0% for omitted option 3) + caption + clinician sources
  const card0 = cards[0];
  const meters0 = card0.findAll((el) => el.getAttribute('role') === 'meter');
  assert.equal(meters0.length, 4);
  assert.deepEqual(
    meters0.map((m) => ({
      now: m.getAttribute('aria-valuenow'),
      tone: m.getAttribute('data-tone'),
      label: m.getAttribute('aria-label'),
    })),
    [
      {now: '11', tone: 'neutral', label: '11% picked option A'},
      {now: '54', tone: 'correct', label: '54% picked option B'},
      {now: '35', tone: 'picked', label: '35% picked option C'},
      {now: '0', tone: 'neutral', label: '0% picked option D'},
    ],
  );
  assert.match(card0.textContent, /Share who picked each option, from 1,240 first attempts\./);
  const details0 = card0.findAll((el) => el.tagName === 'DETAILS' && el.className.includes('student-review-details'));
  assert.equal(details0.length, 1);
  assert.match(details0[0].textContent, /Sources/);
  assert.match(details0[0].textContent, /Checked and signed off by clinicians\./);
  assert.match(details0[0].textContent, /14 Dec/);
  const time0 = details0[0].findAll((el) => el.tagName === 'TIME')[0];
  assert.ok(time0);
  assert.equal(time0.getAttribute('dateTime'), '2026-12-14');
  const links0 = details0[0].findAll((el) => el.tagName === 'A');
  assert.equal(links0.length, 2);
  assert.equal(links0[0].getAttribute('href'), 'https://example.org/gg');
  assert.equal(links0[0].getAttribute('target'), '_blank');
  assert.equal(links0[0].getAttribute('rel'), 'noopener noreferrer');

  // Card 1: 49 attempts (< 50) -> no ShareBars, no sample caption, AI review copy, empty sources fallback
  const card1 = cards[1];
  assert.equal(card1.findAll((el) => el.getAttribute('role') === 'meter').length, 0);
  assert.doesNotMatch(card1.textContent, /Share who picked each option/);
  const details1 = card1.findAll((el) => el.tagName === 'DETAILS' && el.className.includes('student-review-details'));
  assert.equal(details1.length, 1);
  assert.match(details1[0].textContent, /An AI review checked the key and explanations\. Clinicians did not sign off\./);
  assert.match(details1[0].textContent, /No public source links are available for this question\./);

  // Card 2: null optionShares -> no ShareBars, no sample caption, default review copy, empty sources fallback
  const card2 = cards[2];
  assert.equal(card2.findAll((el) => el.getAttribute('role') === 'meter').length, 0);
  assert.doesNotMatch(card2.textContent, /Share who picked each option/);
  const details2 = card2.findAll((el) => el.tagName === 'DETAILS' && el.className.includes('student-review-details'));
  assert.equal(details2.length, 1);
  assert.match(details2[0].textContent, /Review details are not shown for this item\./);
  assert.match(details2[0].textContent, /No public source links are available for this question\./);

  await React.act(async () => {
    root.unmount();
  });
});
