import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const STORAGE_KEY = 'recall.shortcuts.v1';

test('disabling Keyboard shortcuts in Settings persists and blocks single-character keys in QuizFlow while keeping Enter and arrow keys active', async ({page}, info) => {
  await page.goto('/preview/settings');
  const toggle = page.getByRole('switch', {name: 'Keyboard shortcuts'});
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  // Verify accessibility of Settings with the new switch.
  const report = await new AxeBuilder({page}).analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);

  await page.screenshot({path: `shortcuts-test-results/settings-shortcuts-on-${info.project.name}.png`, fullPage: true});

  // Turn shortcuts off and verify persistence across reload.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBe('false');

  await page.screenshot({path: `shortcuts-test-results/settings-shortcuts-off-${info.project.name}.png`, fullPage: true});

  await page.reload();
  await expect(page.getByRole('switch', {name: 'Keyboard shortcuts'})).toHaveAttribute('aria-checked', 'false');

  // In QuizFlow, single-character and Shift-modified shortcuts must not fire when shortcuts are off.
  await page.goto('/preview/practice');
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});
  const secondOption = page.getByRole('radio', {name: /Fixture option two/});
  const buryButton = page.getByRole('button', {name: /^Bury/});
  const suspendButton = page.getByRole('button', {name: /^Suspend/});
  await expect(firstOption).toBeVisible();
  await expect(firstOption).not.toHaveAttribute('aria-keyshortcuts');
  await expect(buryButton).not.toHaveAttribute('aria-keyshortcuts');
  await expect(buryButton.locator('kbd')).toHaveCount(0);
  await expect(suspendButton).not.toHaveAttribute('aria-keyshortcuts');
  await expect(suspendButton.locator('kbd')).toHaveCount(0);

  await page.keyboard.press('1');
  await page.keyboard.press('a');
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+B');
  await page.keyboard.press('Shift+S');
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(secondOption).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Fixture question 1:')).toBeVisible();

  // Arrow keys and Enter remain active.
  await firstOption.focus();
  await page.keyboard.press('ArrowDown');
  await expect(secondOption).toHaveAttribute('aria-checked', 'true');
  await expect(secondOption).toBeFocused();

  // Single-key confidence shortcuts (s/u/g) remain blocked.
  const sureRadio = page.getByRole('radio', {name: /^Sure/});
  const unsureRadio = page.getByRole('radio', {name: /^Unsure/});
  const guessRadio = page.getByRole('radio', {name: /^Guess/});
  await expect(sureRadio).toBeEnabled();
  await page.keyboard.press('s');
  await page.keyboard.press('u');
  await page.keyboard.press('g');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');
  await expect(unsureRadio).toHaveAttribute('aria-checked', 'false');
  await expect(guessRadio).toHaveAttribute('aria-checked', 'false');

  // Selecting confidence normally and pressing Enter submits and grades the question.
  await sureRadio.click();
  await expect(sureRadio).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();

  // In reveal phase, Undo/Bury/Suspend hide kbd badges and aria-keyshortcuts and ignore z/b/Shift+S.
  const undoButton = page.getByRole('button', {name: /^Undo/});
  await expect(undoButton).toBeVisible();
  await expect(undoButton).not.toHaveAttribute('aria-keyshortcuts');
  await expect(undoButton.locator('kbd')).toHaveCount(0);
  await expect(buryButton).not.toHaveAttribute('aria-keyshortcuts');
  await expect(buryButton.locator('kbd')).toHaveCount(0);
  await expect(suspendButton).not.toHaveAttribute('aria-keyshortcuts');
  await expect(suspendButton.locator('kbd')).toHaveCount(0);
  await expect(page.getByRole('button', {name: /Next question/})).toHaveAttribute('aria-keyshortcuts', 'Enter');

  await page.keyboard.press('z');
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+S');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByText('Fixture question 1:')).toBeVisible();

  // Pressing Enter after reveal advances to question 2.
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();

  // Re-enable shortcuts in Settings and verify 1/A/S and review action shortcuts & badges return.
  await page.goto('/preview/settings');
  await page.getByRole('switch', {name: 'Keyboard shortcuts'}).click();
  await expect(page.getByRole('switch', {name: 'Keyboard shortcuts'})).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBe('true');

  await page.goto('/preview/practice');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-keyshortcuts', 'A');
  await expect(page.getByRole('button', {name: /^Bury/})).toHaveAttribute('aria-keyshortcuts', 'Shift+B');
  await expect(page.getByRole('button', {name: /^Suspend/})).toHaveAttribute('aria-keyshortcuts', 'Shift+S');
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('s');
  await expect(page.getByRole('radio', {name: /^Sure/})).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByRole('button', {name: /^Undo/})).toHaveAttribute('aria-keyshortcuts', 'z');
  await expect(page.getByRole('button', {name: /^Undo/}).locator('kbd')).toHaveText('Z');
  await expect(page.getByRole('button', {name: /^Bury/})).toHaveAttribute('aria-keyshortcuts', 'b');
  await expect(page.getByRole('button', {name: /^Bury/}).locator('kbd')).toHaveText('B');
  await expect(page.getByRole('button', {name: /^Suspend/})).toHaveAttribute('aria-keyshortcuts', 'Shift+S');
});

test('StudyFlow and HuntFlow respect the Keyboard shortcuts toggle via usePracticeSession', async ({page}) => {
  // Enabled by default: StudyFlow read-phase badges & Space shortcut work, and test-phase option shortcut works.
  await page.goto('/preview/study');
  const readBury = page.getByRole('button', {name: /^Bury/});
  const readSuspend = page.getByRole('button', {name: /^Suspend/});
  const testMeButton = page.getByRole('button', {name: /Test me/});
  await expect(readBury).toHaveAttribute('aria-keyshortcuts', 'b');
  await expect(readBury.locator('kbd')).toHaveText('B');
  await expect(readSuspend).toHaveAttribute('aria-keyshortcuts', 'Shift+S');
  await expect(testMeButton).toHaveAttribute('aria-keyshortcuts', 'Space Enter');
  await expect(testMeButton.locator('kbd')).toHaveText('Space');
  await page.keyboard.press('Space');
  await expect(page.locator('.q2-question')).toBeVisible();
  await expect(page.getByRole('radio', {name: /Fixture option two/})).toHaveAttribute('aria-keyshortcuts', 'B');
  await page.keyboard.press('2');
  await expect(page.getByRole('radio', {name: /Fixture option two/})).toHaveAttribute('aria-checked', 'true');

  // HuntFlow option shortcut also works when enabled.
  await page.goto('/preview/hunt');
  await page.getByRole('button', {name: /Start 5 questions/}).click();
  await expect(page.locator('.q2-question')).toBeVisible();
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-keyshortcuts', 'A');
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-checked', 'true');

  // Disable shortcuts and verify StudyFlow read/test phases and HuntFlow block shortcuts and hide badges.
  await page.evaluate((k) => window.localStorage.setItem(k, 'false'), STORAGE_KEY);
  await page.goto('/preview/study');
  await expect(readBury).not.toHaveAttribute('aria-keyshortcuts');
  await expect(readBury.locator('kbd')).toHaveCount(0);
  await expect(readSuspend).not.toHaveAttribute('aria-keyshortcuts');
  await expect(readSuspend.locator('kbd')).toHaveCount(0);
  await expect(testMeButton).toHaveAttribute('aria-keyshortcuts', 'Enter');
  await expect(testMeButton.locator('kbd')).toHaveCount(0);

  await page.keyboard.press('Space');
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+S');
  await expect(testMeButton).toBeVisible();
  await expect(page.locator('.q2-question')).toHaveCount(0);

  // Enter still starts the test phase in StudyFlow.
  await page.keyboard.press('Enter');
  await expect(page.locator('.q2-question')).toBeVisible();
  await expect(page.getByRole('radio', {name: /Fixture option two/})).not.toHaveAttribute('aria-keyshortcuts');
  await page.keyboard.press('2');
  await page.keyboard.press('Shift+B');
  await page.keyboard.press('Shift+S');
  await expect(page.getByRole('radio', {name: /Fixture option two/})).toHaveAttribute('aria-checked', 'false');

  await page.goto('/preview/hunt');
  await page.getByRole('button', {name: /Start 5 questions/}).click();
  await expect(page.getByRole('radio', {name: /Fixture option one/})).not.toHaveAttribute('aria-keyshortcuts');
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-checked', 'false');
});

test('Delete everything in Settings clears recall.shortcuts.v1 from localStorage', async ({page}) => {
  await page.goto('/preview/settings');
  await page.getByRole('switch', {name: 'Keyboard shortcuts'}).click();
  expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBe('false');

  await page.getByRole('button', {name: 'Delete everything'}).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', {name: 'Delete everything'}).last().click();
  await expect(page.getByText('Your study data was deleted.')).toBeVisible();
  expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBeNull();
});
