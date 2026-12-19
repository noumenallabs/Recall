import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('shared RadioGroup primitive and hook are exported from components/ui', () => {
  const radioGroup = src('components/ui/RadioGroup.tsx');
  assert.match(radioGroup, /export function useRovingRadioGroup/);
  assert.match(radioGroup, /export function RadioGroup/);
  assert.match(radioGroup, /ArrowRight/);
  assert.match(radioGroup, /ArrowDown/);
  assert.match(radioGroup, /ArrowLeft/);
  assert.match(radioGroup, /ArrowUp/);
  assert.match(radioGroup, /Home/);
  assert.match(radioGroup, /End/);
  assert.match(radioGroup, /rovingIndex\s*=\s*checkedIndex >= 0 \? checkedIndex : 0/);
  assert.match(radioGroup, /tabIndex:\s*index === rovingIndex \? 0 : -1/);

  const uiIndex = src('components/ui/index.ts');
  assert.match(uiIndex, /export \{RadioGroup, useRovingRadioGroup\} from '\.\/RadioGroup'/);
});

test('all five student flows use shared RadioGroup and preserve multi-select checkboxes', () => {
  const flows = [
    {file: 'components/student/MockExamFlow.tsx', minGroups: 2},
    {file: 'components/student/ServerMockFlow.tsx', minGroups: 2},
    {file: 'components/student/LogFlow.tsx', minGroups: 1},
    {file: 'components/student/SetBuilder.tsx', minGroups: 2},
    {file: 'components/ui/SegmentedTabs.tsx', minGroups: 1},
  ];

  for (const {file, minGroups} of flows) {
    const code = src(file);
    // SettingsForm's exam picker uses SegmentedTabs in radiogroup mode, which renders the same roving radio pattern.
    const matches = code.match(/<RadioGroup\b|<SegmentedTabs\s+mode="radiogroup"/g) ?? [];
    assert.ok(
      matches.length >= minGroups,
      `${file} expected at least ${minGroups} <RadioGroup> usages, found ${matches.length}`,
    );
    assert.doesNotMatch(code, /role="radiogroup"/, `${file} should not hand-roll role="radiogroup"`);
  }

  const settings = src('components/student/SettingsForm.tsx');
  assert.match(settings, /<SegmentedTabs[\s\S]*mode="radiogroup"/, 'SettingsForm should use SegmentedTabs in radiogroup mode');
  assert.doesNotMatch(settings, /role="radiogroup"/, 'SettingsForm should not hand-roll role="radiogroup"');

  for (const file of ['components/student/MockExamFlow.tsx', 'components/student/ServerMockFlow.tsx']) {
    const code = src(file);
    assert.match(code, /role="group"/, `${file} must preserve role="group" for multiple selection`);
    assert.match(code, /role="checkbox"/, `${file} must preserve role="checkbox" for multiple selection`);
  }
});

test('SetBuilder radio chips omit prohibited aria-pressed and globals.css styles aria-checked', () => {
  const setBuilder = src('components/student/SetBuilder.tsx');
  assert.doesNotMatch(setBuilder, /role="radio"[\s\S]{0,160}aria-pressed/);
  assert.doesNotMatch(setBuilder, /aria-checked=\{difficulty === d\.id\}[\s\S]{0,60}aria-pressed/);
  assert.doesNotMatch(setBuilder, /aria-checked=\{checkpointSize === c\}[\s\S]{0,60}aria-pressed/);

  const css = src('app/globals.css');
  assert.match(css, /\.ui-chip\[aria-pressed="true"\],\s*\.ui-chip\[aria-checked="true"\]/);
});

test('LogFlow concept search combobox dismisses listbox on Escape and reopens on edit or arrows', () => {
  const logFlow = src('components/student/LogFlow.tsx');
  assert.match(logFlow, /const \[listDismissed, setListDismissed\] = useState\(false\)/);
  assert.match(logFlow, /const listOpen = results\.length > 0 && !listDismissed/);
  assert.match(logFlow, /event\.key === 'Escape'/);
  assert.match(logFlow, /setListDismissed\(true\)/);
  assert.match(logFlow, /setListDismissed\(false\)/);
});
