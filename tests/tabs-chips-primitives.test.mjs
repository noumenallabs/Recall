import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|tsx|css)$/.test(entry)) out.push(full);
  }
  return out;
}

test('SegmentedTabs supports roving tabIndex, arrow/Home/End keys, aria-controls, and omits aria-current on role="tab"', () => {
  const seg = src("components/ui/SegmentedTabs.tsx");
  assert.match(seg, /^["']use client["'];/);
  assert.match(seg, /ArrowRight/);
  assert.match(seg, /ArrowLeft/);
  assert.match(seg, /Home/);
  assert.match(seg, /End/);
  assert.match(seg, /tabIndex=\{index === rovingIndex \? 0 : -1\}/);
  assert.match(seg, /aria-controls=\{!isRadio \? item\.controls : undefined\}/);
  // aria-current should only appear in nav mode, never on role="tab" buttons
  const buttonSection = seg.slice(seg.indexOf("const isRadio"));
  assert.doesNotMatch(buttonSection, /aria-current/);
});

test("Tabs uses unified .ui-segmented elevation and keeps tabpanel ARIA wiring", () => {
  const tabs = src("components/ui/Tabs.tsx");
  assert.match(tabs, /["']ui-segmented["']/);
  assert.match(tabs, /["']ui-segmented__item["']/);
  assert.match(tabs, /data-active=\{isSelected \? ["']true["'] : undefined\}/);
  assert.match(tabs, /role="tabpanel"/);
  assert.match(tabs, /aria-controls=\{panelId\}/);
});

test("LogFlow, BankHub, and SetSizePicker use SegmentedTabs with proper ARIA", () => {
  const logFlow = src("components/student/LogFlow.tsx");
  assert.match(
    logFlow,
    /<SegmentedTabs[\s\S]*mode="tablist"[\s\S]*label="Entry method"/,
  );
  assert.match(logFlow, /controls:\s*["']log-mode-panel-single["']/);
  assert.match(logFlow, /controls:\s*["']log-mode-panel-bulk["']/);
  assert.doesNotMatch(logFlow, /log-mode-tab-anki|log-mode-panel-anki/);
  assert.match(
    logFlow,
    /\{!gtId \? \(\s*<SegmentedTabs[\s\S]*label="Log source"/,
  );
  assert.match(logFlow, /tabId:\s*["']log-source-tab-gt["']/);
  assert.match(logFlow, /tabId:\s*["']log-source-tab-anki["']/);

  const bankHub = src("components/student/BankHub.tsx");
  assert.match(
    bankHub,
    /<SegmentedTabs[\s\S]*mode="tablist"[\s\S]*label="Questions views"/,
  );
  assert.doesNotMatch(bankHub, /aria-current/);

  const picker = src("components/student/SetSizePicker.tsx");
  assert.match(
    picker,
    /<SegmentedTabs[\s\S]*mode="radiogroup"[\s\S]*size="compact"/,
  );
  assert.match(picker, /realActions\.setSetSizeAction/);
});

test("Chip primitive supports default/compact sizes, row layout, optional showCheck, count badge, and radio-safe aria-pressed", () => {
  const chip = src("components/ui/Chip.tsx");
  assert.match(
    chip,
    /export type ChipSize = ["']default["'] \| ["']compact["']/,
  );
  assert.match(chip, /export type ChipLayout = ["']pill["'] \| ["']row["']/);
  assert.match(chip, /ui-chip--compact/);
  assert.match(chip, /ui-chip--row/);
  assert.match(chip, /showCheck = true/);
  assert.match(chip, /ui-chip__count/);
  assert.match(chip, /aria-pressed=\{isRadio \? undefined : selected\}/);

  const css = src("app/globals.css");
  assert.match(
    css,
    /\.ui-segmented\s*\{[\s\S]*?border:\s*1px solid var\(--control-border\);/,
  );
  assert.match(css, /\.ui-chip--compact\s*\{[\s\S]*?min-height:\s*36px;/);
  assert.match(css, /\.ui-chip--row\s*\{[\s\S]*?width:\s*100%;/);
  assert.match(
    css,
    /\.ui-chip\s*\{[\s\S]*?border:\s*1px solid var\(--control-border\);/,
  );
  // Active chip must not change border width or font weight
  const activeBlock = css.match(
    /\.ui-chip\[aria-pressed="true"\],\s*\.ui-chip\[aria-checked="true"\]\s*\{([^}]*)\}/,
  );
  assert.ok(activeBlock, "expected active .ui-chip CSS block");
  assert.doesNotMatch(
    activeBlock[1],
    /border-width|border:\s*1\.5px|font-weight/,
  );
});

test("zero remaining references to obsolete tab and chip classes across app/ and components/", () => {
  const forbidden = [
    /\brd-set-seg__btn\b/,
    /\brd-bank-chip\b/,
    /\bplatform-chip\b/,
    /\bchip-filter\b/,
    /\bmp-size-picker__seg\b/,
    /\brd-bulk-tabs\b/,
    /\brd-bank-tabs\b/,
    /\bh2-exam-setup__segmented\b/,
    /\bh2-exam-setup__seg-btn\b/,
    /\bh2-exam-setup__chip\b/,
    /\bplanner-segmented\b/,
    /\brd-reset-chip\b/,
    /\bet-unit-toggle\b/,
    /\bet-unit-btn\b/,
  ];

  const files = [
    ...walkFiles(join(ROOT, "app")),
    ...walkFiles(join(ROOT, "components")),
  ];
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    for (const pattern of forbidden) {
      assert.doesNotMatch(
        content,
        pattern,
        `Found obsolete class ${pattern} in ${file.replace(ROOT, "")}`,
      );
    }
  }
});
