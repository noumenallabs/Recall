// Source-level guards for shared FileUploadButton accessibility (WCAG 2.2 SC 4.1.2, 1.3.1, 2.4.7).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("FileUploadButton primitive is exported and encapsulates hidden file input with Button", () => {
  const index = src("components/ui/index.ts");
  assert.match(
    index,
    /export \{\s*FileUploadButton\s*\} from ['"]\.\/FileUploadButton['"]/,
  );
  assert.match(
    index,
    /export type \{\s*FileUploadButtonProps\s*\} from ['"]\.\/FileUploadButton['"]/,
  );

  const comp = src("components/ui/FileUploadButton.tsx");
  assert.match(comp, /^['"]use client['"];/);
  assert.match(
    comp,
    /import \{\s*Button,\s*type ButtonProps\s*\} from ['"]\.\/Button['"]/,
  );
  assert.match(comp, /type="file"/);
  assert.match(comp, /\bhidden\b/);
  assert.match(comp, /tabIndex=\{-1\}/);
  assert.match(comp, /aria-hidden="true"/);
  assert.match(comp, /event\.target\.value = ['"]['"]/);
  assert.match(comp, /inputRef\.current\?\.click\(\)/);
  assert.match(comp, /<Button\b/);
  assert.doesNotMatch(comp, /className="sr-only"/);
});

test("LogFlow uses FileUploadButton with no raw or .sr-only file inputs", () => {
  const log = src("components/student/LogFlow.tsx");
  assert.match(
    log,
    /import \{[^}]*\bFileUploadButton\b[^}]*\} from ['"]\.\.\/ui\/FileUploadButton['"]/,
  );
  assert.match(log, /<FileUploadButton[\s\S]*inputId="gt-bulk-csv"/);
  assert.doesNotMatch(log, /type="file"/);
  assert.doesNotMatch(log, /bulkFileInputRef/);
});

test("LogFlow offers the Anki FileUploadButton only inside the ankiRows === null branch", () => {
  const log = src("components/student/LogFlow.tsx");
  assert.match(log, /<FileUploadButton[\s\S]*inputId="anki-import-file"/);
  assert.doesNotMatch(log, /ankiFileRef/);

  const nullBranchIdx = log.indexOf("ankiRows === null ?");
  const uploadIdx = log.indexOf("<FileUploadButton", nullBranchIdx);
  const reviewIdx = log.indexOf("<BulkImportReview", nullBranchIdx);
  assert.ok(nullBranchIdx > 0, "expected an ankiRows === null branch");
  assert.ok(
    uploadIdx > nullBranchIdx && uploadIdx < reviewIdx,
    "FileUploadButton must render before BulkImportReview",
  );

  // Anki import moved out of Settings, so Settings has no file input at all.
  const settings = src("components/student/SettingsForm.tsx");
  assert.doesNotMatch(settings, /type="file"|FileUploadButton/);
});
