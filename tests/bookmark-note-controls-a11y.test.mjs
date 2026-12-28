// Accessibility and contract tests for BookmarkButton, OptionButton, QuestionNoteEditor,
// MockReviewClient, BankHub, and QuestionView (WCAG 2.2 SC 4.1.2, 2.4.6, 2.5.3).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require = createRequire(import.meta.url);
const swc = require('next/dist/build/swc/index.js');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

const src = (p) => readFileSync(path.join(ROOT, p), 'utf8');

const moduleCache = new Map();

function loadTsxModule(relPath) {
  const absPath = path.resolve(ROOT, relPath);
  if (moduleCache.has(absPath)) return moduleCache.get(absPath).exports;

  const code = readFileSync(absPath, 'utf8');
  const transformed = swc.transformSync(code, {
    filename: absPath,
    jsc: {
      parser: {syntax: 'typescript', tsx: true},
      transform: {react: {runtime: 'automatic'}},
      target: 'es2022',
    },
    module: {type: 'commonjs'},
  });

  const mod = {exports: {}};
  moduleCache.set(absPath, mod);

  const localRequire = (specifier) => {
    if (specifier.startsWith('.')) {
      const base = path.resolve(path.dirname(absPath), specifier);
      for (const ext of ['.tsx', '.ts', '.mjs', '.js']) {
        const candidate = base.endsWith(ext) ? base : `${base}${ext}`;
        try {
          readFileSync(candidate, 'utf8');
          if (candidate.endsWith('.tsx') || candidate.endsWith('.ts')) {
            return loadTsxModule(path.relative(ROOT, candidate));
          }
          return require(candidate);
        } catch {
          // try next extension
        }
      }
    }
    return require(specifier);
  };

  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) {\n${transformed.code}\n})`,
    {filename: absPath},
  );
  fn(mod.exports, localRequire, mod, absPath, path.dirname(absPath));
  return mod.exports;
}

const {BookmarkButton} = loadTsxModule('components/ui/BookmarkButton.tsx');
const {OptionButton} = loadTsxModule('components/ui/OptionButton.tsx');
const {QuestionNoteEditor, QuestionNotePreview} = loadTsxModule('components/student/QuestionNoteEditor.tsx');
const {ManageTagsSheet} = loadTsxModule('components/student/ManageTagsSheet.tsx');

test('BookmarkButton is exported from components/ui/index.ts and renders stable Save label with aria-pressed', () => {
  const index = src('components/ui/index.ts');
  assert.match(index, /export \{BookmarkButton\} from '\.\/BookmarkButton'/);
  assert.match(index, /export type \{BookmarkButtonProps\} from '\.\/BookmarkButton'/);

  const idleHtml = renderToStaticMarkup(
    React.createElement(BookmarkButton, {
      saved: false,
      itemLabel: 'Q12, Renal physiology',
      onClick: () => {},
    }),
  );
  assert.match(idleHtml, /<button[^>]*type="button"/);
  assert.match(idleHtml, /class="mp-save-btn"/);
  assert.match(idleHtml, /aria-pressed="false"/);
  assert.match(idleHtml, /aria-label="Save Q12, Renal physiology"/);
  assert.match(idleHtml, /fill="none"/);
  assert.match(idleHtml, /aria-hidden="true"/);
  assert.match(idleHtml, /<span>Save<\/span>/);
  assert.doesNotMatch(idleHtml, /<span>Saved<\/span>/);

  const savedHtml = renderToStaticMarkup(
    React.createElement(BookmarkButton, {
      saved: true,
      itemLabel: 'Q12, Renal physiology',
      onClick: () => {},
    }),
  );
  assert.match(savedHtml, /aria-pressed="true"/);
  assert.match(savedHtml, /aria-label="Save Q12, Renal physiology"/);
  assert.match(savedHtml, /fill="currentColor"/);
  assert.match(savedHtml, /<span>Save<\/span>/);
  assert.doesNotMatch(savedHtml, /<span>Saved<\/span>/);

  const busyNoContextHtml = renderToStaticMarkup(
    React.createElement(BookmarkButton, {
      saved: false,
      busy: true,
      onClick: () => {},
    }),
  );
  assert.match(busyNoContextHtml, /disabled=""/);
  assert.doesNotMatch(busyNoContextHtml, /aria-label=/);
});

test('OptionButton keeps strikeLabel constant as Cross out option {letter} while toggling aria-pressed', () => {
  const idleHtml = renderToStaticMarkup(
    React.createElement(
      OptionButton,
      {
        letter: 'A',
        state: 'idle',
        onToggleEliminate: () => {},
      },
      'Glomerular filtration',
    ),
  );
  assert.match(idleHtml, /class="ui-option__strike"[^>]*aria-pressed="false"/);
  assert.match(idleHtml, /aria-label="Cross out option A"/);
  assert.match(idleHtml, /title="Cross out option A"/);
  assert.doesNotMatch(idleHtml, /Restore option A/);

  const eliminatedHtml = renderToStaticMarkup(
    React.createElement(
      OptionButton,
      {
        letter: 'A',
        state: 'eliminated',
        onToggleEliminate: () => {},
      },
      'Glomerular filtration',
    ),
  );
  assert.match(eliminatedHtml, /class="ui-option__strike"[^>]*aria-pressed="true"/);
  assert.match(eliminatedHtml, /aria-label="Cross out option A"/);
  assert.match(eliminatedHtml, /title="Cross out option A"/);
  assert.doesNotMatch(eliminatedHtml, /Restore option A/);
});

test('QuestionNoteEditor and QuestionNotePreview support itemLabel context and default cleanly when omitted', () => {
  const defaultEditorHtml = renderToStaticMarkup(
    React.createElement(QuestionNoteEditor, {
      note: 'Initial note',
      onSave: () => true,
      onClose: () => {},
    }),
  );
  assert.match(defaultEditorHtml, /<section class="mp-note-panel" aria-label="Personal note">/);
  assert.doesNotMatch(defaultEditorHtml, /aria-label="Save &amp; close note for /);
  assert.doesNotMatch(defaultEditorHtml, /aria-label="Cancel note for /);
  assert.doesNotMatch(defaultEditorHtml, /aria-label="Clear for /);

  const scopedEditorHtml = renderToStaticMarkup(
    React.createElement(QuestionNoteEditor, {
      note: 'Initial note',
      itemLabel: 'Q12, Renal physiology',
      onSave: () => true,
      onClose: () => {},
    }),
  );
  assert.match(scopedEditorHtml, /<section class="mp-note-panel" aria-label="Personal note for Q12, Renal physiology">/);
  assert.match(scopedEditorHtml, /Your note<span class="sr-only"> for Q12, Renal physiology<\/span>/);
  assert.match(scopedEditorHtml, /aria-label="Save &amp; close note for Q12, Renal physiology"[^>]*>Save &amp; close<\/button>/);
  assert.match(scopedEditorHtml, /aria-label="Cancel note for Q12, Renal physiology"[^>]*>Cancel<\/button>/);
  assert.match(scopedEditorHtml, /aria-label="Clear for Q12, Renal physiology"[^>]*>Clear<\/button>/);

  const defaultPreviewHtml = renderToStaticMarkup(
    React.createElement(QuestionNotePreview, {
      note: 'Saved note',
      onEdit: () => {},
    }),
  );
  assert.match(defaultPreviewHtml, /<section class="mp-note-preview" aria-label="Personal note">/);
  assert.doesNotMatch(defaultPreviewHtml, /aria-label="Edit note for /);

  const scopedPreviewHtml = renderToStaticMarkup(
    React.createElement(QuestionNotePreview, {
      note: 'Saved note',
      itemLabel: 'Renal physiology',
      onEdit: () => {},
    }),
  );
  assert.match(scopedPreviewHtml, /<section class="mp-note-preview" aria-label="Personal note for Renal physiology">/);
  assert.match(scopedPreviewHtml, /aria-label="Edit note for Renal physiology"[^>]*>Edit note<\/button>/);
});

test('MockReviewClient, QuestionView, and BankHub use BookmarkButton and pass unique item-scoped labels', () => {
  const mockReview = src('components/student/MockReviewClient.tsx');
  assert.match(mockReview, /import \{BookmarkButton\} from '\.\.\/ui\/BookmarkButton'/);
  assert.doesNotMatch(mockReview, /className="mp-save-btn"/);
  assert.match(mockReview, /const itemLabel = `Q\$\{it\.itemIndex \+ 1\}, \$\{it\.title\}`/);
  assert.match(mockReview, /<BookmarkButton[\s\S]*?itemLabel=\{itemLabel\}/);
  assert.match(mockReview, /className="mp-note-btn"[\s\S]*?aria-label=\{`Note for \$\{itemLabel\}`\}/);
  assert.match(mockReview, /<QuestionNoteEditor[\s\S]*?itemLabel=\{itemLabel\}/);
  assert.match(mockReview, /<QuestionNotePreview[\s\S]*?itemLabel=\{itemLabel\}/);

  const questionView = src('components/student/QuestionView.tsx');
  assert.match(questionView, /import \{BookmarkButton\} from '\.\.\/ui\/BookmarkButton'/);
  assert.doesNotMatch(questionView, /className="mp-save-btn"/);
  assert.match(questionView, /<BookmarkButton[\s\S]*?saved=\{saved\}[\s\S]*?busy=\{saveBusy\}[\s\S]*?itemLabel=\{stemLabel\}/);

  const savedTab = src('components/student/BankSavedTab.tsx');
  assert.match(
    savedTab,
    /className="rd-saved-note-toggle"[\s\S]*?aria-label=\{`\$\{noteText \? 'Edit note' : 'Add note'\} for \$\{item\.title\}`\}/,
  );
  assert.match(savedTab, /const trimmedTitle = \(item\.title \?\? ''\)\.trim\(\);/);
  assert.match(savedTab, /const tagAriaLabel = trimmedTitle \? `Tag \$\{trimmedTitle\}` : 'Tag';/);
  assert.match(
    savedTab,
    /<Chip[^>]*?aria-expanded=\{editingTagsItemId === item\.itemId\}[\s\S]*?aria-label=\{tagAriaLabel\}[\s\S]*?className="rd-saved-tag-add"[\s\S]*?<span>Tag<\/span>/,
  );
  assert.match(savedTab, /<QuestionNoteEditor[\s\S]*?itemLabel=\{item\.title\}/);
  assert.match(savedTab, /<QuestionNotePreview[\s\S]*?itemLabel=\{item\.title\}/);
});

test('ManageTagsSheet renders tag-scoped Rename and Delete accessible names on row and confirmation buttons', () => {
  const html = renderToStaticMarkup(
    React.createElement(ManageTagsSheet, {
      open: true,
      onClose: () => {},
      tags: [
        {key: 'custom-1', label: 'Exam week', isPreset: false, count: 3},
        {key: 'custom-2', label: 'Renal traps', isPreset: false, count: 1},
        {key: 'custom-blank', label: '   ', isPreset: false, count: 0},
      ],
      onCreateTag: async () => ({ok: false, message: 'noop'}),
      onRenameTag: async () => ({ok: false, message: 'noop'}),
      onDeleteTag: async () => ({ok: false, message: 'noop'}),
    }),
  );

  assert.match(html, /aria-label="Rename Exam week"[^>]*>Rename<\/button>/);
  assert.match(html, /aria-label="Delete Exam week"[^>]*>Delete<\/button>/);
  assert.match(html, /aria-label="Rename Renal traps"[^>]*>Rename<\/button>/);
  assert.match(html, /aria-label="Delete Renal traps"[^>]*>Delete<\/button>/);
  // Blank/whitespace tag label falls back cleanly without a trailing space.
  assert.match(html, /aria-label="Rename"[^>]*>Rename<\/button>/);
  assert.match(html, /aria-label="Delete"[^>]*>Delete<\/button>/);
  assert.doesNotMatch(html, /aria-label="(?:Rename|Delete) "/);

  // Verify the inline delete confirmation Button also exposes the tag-scoped Delete aria-label.
  const manageTagsSheet = src('components/student/ManageTagsSheet.tsx');
  assert.match(manageTagsSheet, /const trimmedLabel = \(tag\.label \?\? ''\)\.trim\(\);/);
  assert.match(manageTagsSheet, /const renameAriaLabel = trimmedLabel \? `Rename \$\{trimmedLabel\}` : 'Rename';/);
  assert.match(manageTagsSheet, /const deleteAriaLabel = trimmedLabel \? `Delete \$\{trimmedLabel\}` : 'Delete';/);
  assert.match(
    manageTagsSheet,
    /isConfirming \? \([\s\S]*?<Button[\s\S]*?aria-label=\{deleteAriaLabel\}[\s\S]*?onClick=\{\(\) => void handleDelete\(tag\)\}[\s\S]*?>\s*Delete\s*<\/Button>/,
  );
});
