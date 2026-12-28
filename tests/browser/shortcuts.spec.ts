import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const STORAGE_KEY = 'recall.shortcuts.v1';

/** Skip today and Pause card live in the footer's More sheet. Checks their hints, then closes the sheet and drops focus. */
async function expectQueueHints(page: Page, bury: string | null, suspend: string | null) {
  await page.getByRole('button', {name: /^More/}).click();
  const sheet = page.getByRole('dialog');
  for (const [name, hint] of [[/Skip today/, bury], [/Pause card/, suspend]] as const) {
    const button = sheet.getByRole('button', {name});
    await expect(button).toBeVisible();
    if (hint === null) {
      await expect(button).not.toHaveAttribute('aria-keyshortcuts');
      await expect(button.locator('kbd')).toHaveCount(0);
    } else {
      await expect(button).toHaveAttribute('aria-keyshortcuts', hint);
      await expect(button.locator('kbd')).toHaveCount(1);
    }
  }
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

test('disabling Keyboard shortcuts in Settings persists and blocks single-character keys in QuizFlow while keeping Enter and arrow keys active', async ({page}, info) => {
  await page.goto('/preview/settings', {waitUntil: 'networkidle'});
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

  // In QuizFlow, single-character keys (1-9, A-H, S/U/G, Shift+B, Shift+S) must not fire when shortcuts are off.
  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});
  const secondOption = page.getByRole('radio', {name: /Fixture option two/});
  await expect(firstOption).toBeVisible();
  await expect(firstOption).not.toHaveAttribute('aria-keyshortcuts');

  // Test-phase footer Bury and Suspend buttons omit aria-keyshortcuts and single-key kbd hints.
  await expectQueueHints(page, null, null);

  await page.keyboard.press('1');
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+B');
  await page.keyboard.press('Shift+S');
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(secondOption).toHaveAttribute('aria-checked', 'false');

  // Arrow keys and Enter remain active.
  await firstOption.focus();
  await page.keyboard.press('ArrowDown');
  await expect(secondOption).toHaveAttribute('aria-checked', 'true');
  await expect(secondOption).toBeFocused();

  // Single-key confidence shortcuts (s/u/g) remain blocked.
  const sureRadio = page.getByRole('radio', {name: /^Sure/});
  await expect(sureRadio).toBeEnabled();
  await page.keyboard.press('s');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');

  // Selecting confidence normally and pressing Enter submits and grades the question.
  await sureRadio.click();
  await expect(sureRadio).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();

  // Reveal-phase footer Undo, Bury, and Suspend buttons omit aria-keyshortcuts and kbd hints, and z/b/Shift+S do not fire.
  const revealUndoBtn = page.getByRole('button', {name: /Undo/});
  await expect(revealUndoBtn).not.toHaveAttribute('aria-keyshortcuts');
  await expect(revealUndoBtn.locator('kbd')).toHaveCount(0);
  await expectQueueHints(page, null, null);

  await page.keyboard.press('z');
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+S');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByText('Fixture question 1:')).toBeVisible();

  // Pressing Enter after reveal advances to question 2.
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();

  // Re-enable shortcuts in Settings and verify 1/A/S and review action shortcuts work again.
  await page.goto('/preview/settings', {waitUntil: 'networkidle'});
  await page.getByRole('switch', {name: 'Keyboard shortcuts'}).click();
  await expect(page.getByRole('switch', {name: 'Keyboard shortcuts'})).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBe('true');

  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-keyshortcuts', 'A');
  await expectQueueHints(page, 'Shift+B', 'Shift+S');
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('s');
  await expect(page.getByRole('radio', {name: /^Sure/})).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByRole('button', {name: /Undo/})).toHaveAttribute('aria-keyshortcuts', 'z');
  await expect(page.getByRole('button', {name: /Undo/}).locator('kbd')).toHaveText('Z');
  await expectQueueHints(page, 'b', 'Shift+S');

  // Pressing z undoes the attempt when shortcuts are enabled.
  await page.keyboard.press('z');
  await expect(page.locator('.q2-action-banner').getByText('Last answer undone. Choose again.')).toBeVisible();
});

test('StudyFlow and HuntFlow respect the Keyboard shortcuts toggle via usePracticeSession and useReviewShortcuts', async ({page}) => {
  // Enabled by default: StudyFlow read-phase hints and Space shortcut work, and test-phase shortcuts work.
  await page.goto('/preview/study', {waitUntil: 'networkidle'});
  const testMeBtn = page.getByRole('button', {name: /Test me/});
  await expectQueueHints(page, 'b', 'Shift+S');
  await expect(testMeBtn).toHaveAttribute('aria-keyshortcuts', 'Space Enter');
  await expect(testMeBtn.locator('kbd')).toHaveText('Space');

  await page.keyboard.press('Space');
  await expect(page.locator('.q2-question')).toBeVisible();
  await expect(page.getByRole('radio', {name: /Fixture option two/})).toHaveAttribute('aria-keyshortcuts', 'B');
  await page.keyboard.press('2');
  await expect(page.getByRole('radio', {name: /Fixture option two/})).toHaveAttribute('aria-checked', 'true');

  // HuntFlow option shortcut also works when enabled.
  await page.goto('/preview/hunt', {waitUntil: 'networkidle'});
  await page.getByRole('button', {name: /Start 5 questions/}).click();
  await expect(page.locator('.q2-question')).toBeVisible();
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-keyshortcuts', 'A');
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-checked', 'true');

  // Disable shortcuts and verify StudyFlow (read, test, reveal) and HuntFlow block single-key shortcuts and hide hints.
  await page.evaluate((k) => window.localStorage.setItem(k, 'false'), STORAGE_KEY);
  await page.goto('/preview/study', {waitUntil: 'networkidle'});

  const disabledTestMe = page.getByRole('button', {name: /Test me/});
  await expectQueueHints(page, null, null);
  await expect(disabledTestMe).toHaveAttribute('aria-keyshortcuts', 'Enter');
  await expect(disabledTestMe.locator('kbd')).toHaveText('Enter');

  // In read phase, b, Shift+S, and Space do not fire when shortcuts are off; Enter still enters test phase.
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+S');
  await page.keyboard.press('Space');
  await expect(disabledTestMe).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(page.locator('.q2-question')).toBeVisible();
  await expect(page.getByRole('radio', {name: /Fixture option two/})).not.toHaveAttribute('aria-keyshortcuts');
  await expectQueueHints(page, null, null);

  await page.keyboard.press('2');
  await page.keyboard.press('Shift+B');
  await page.keyboard.press('Shift+S');
  await expect(page.getByRole('radio', {name: /Fixture option two/})).toHaveAttribute('aria-checked', 'false');

  // Answer normally and verify reveal phase blocks z, b, Shift+S and hides footer hints.
  await page.getByRole('radio', {name: /Fixture option two/}).click();
  await page.getByRole('radio', {name: /^Sure/}).click();
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByRole('button', {name: /Undo/})).not.toHaveAttribute('aria-keyshortcuts');
  await expect(page.getByRole('button', {name: /Undo/}).locator('kbd')).toHaveCount(0);
  await expectQueueHints(page, null, null);
  await page.keyboard.press('z');
  await page.keyboard.press('b');
  await page.keyboard.press('Shift+S');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();

  await page.goto('/preview/hunt', {waitUntil: 'networkidle'});
  await page.getByRole('button', {name: /Start 5 questions/}).click();
  await expect(page.getByRole('radio', {name: /Fixture option one/})).not.toHaveAttribute('aria-keyshortcuts');
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-checked', 'false');
});

test('Delete everything in Settings clears recall.shortcuts.v1 from localStorage', async ({page}) => {
  await page.goto('/preview/settings', {waitUntil: 'networkidle'});
  await page.getByRole('switch', {name: 'Keyboard shortcuts'}).click();
  expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBe('false');

  await page.getByRole('button', {name: 'Delete everything'}).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', {name: 'Delete everything'}).last().click();
  await expect(page.getByRole('heading', {name: 'Your study data was deleted.'})).toBeVisible();
  expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBeNull();
});

test('Lab values drawer suppresses single-key shortcuts on unit toggles and close button while keeping Escape and Shift+L active', async ({page}, info) => {
  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});
  const secondOption = page.getByRole('radio', {name: /Fixture option two/});
  const sureRadio = page.getByRole('radio', {name: /^Sure/});
  await expect(firstOption).toBeVisible();

  const isMobile = info.project.name === 'mobile';
  const labsTrigger = page.getByRole('button', {name: 'Labs'});

  // Open Lab values drawer via trigger button.
  await labsTrigger.click();
  const labsContainer = isMobile
    ? page.getByRole('dialog', {name: 'Lab values'})
    : page.getByRole('region', {name: 'Lab values'});
  await expect(labsContainer).toBeVisible();
  await expect(labsContainer).toHaveAttribute('data-exam-tool', 'labs');

  const siButton = labsContainer.getByRole('radio', {name: 'SI', exact: true});
  const closeButton = isMobile
    ? labsContainer.getByRole('button', {name: 'Close', exact: true})
    : labsContainer.getByRole('button', {name: 'Close lab values'});

  // Focus the SI unit toggle and verify single-key shortcuts do not mutate the quiz.
  await siButton.focus();
  await expect(siButton).toBeFocused();
  for (const key of ['a', '1', 's', 'Shift+B', 'Shift+S']) {
    await page.keyboard.press(key);
  }
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(secondOption).toHaveAttribute('aria-checked', 'false');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');

  // Focus the drawer/sheet close button and verify single-key shortcuts remain suppressed.
  await closeButton.focus();
  await expect(closeButton).toBeFocused();
  for (const key of ['a', '1', 's', 'Shift+B', 'Shift+S']) {
    await page.keyboard.press(key);
  }
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(secondOption).toHaveAttribute('aria-checked', 'false');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');

  // Escape closes the drawer.
  await page.keyboard.press('Escape');
  await expect(labsContainer).toBeHidden();

  // Select option 1, then re-open Labs via Shift+L and verify 's' does not select Sure while focused inside Labs.
  await page.keyboard.press('1');
  await expect(firstOption).toHaveAttribute('aria-checked', 'true');
  await expect(sureRadio).toBeEnabled();

  await page.keyboard.press('Shift+L');
  await expect(labsContainer).toBeVisible();

  await siButton.focus();
  await page.keyboard.press('s');
  await page.keyboard.press('2');
  await expect(firstOption).toHaveAttribute('aria-checked', 'true');
  await expect(secondOption).toHaveAttribute('aria-checked', 'false');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');

  await closeButton.focus();
  await page.keyboard.press('s');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');

  // Shift+L closes the drawer when focus is on a non-editable drawer control.
  await page.keyboard.press('Shift+L');
  await expect(labsContainer).toBeHidden();

  // On desktop, clicking back into the question while Labs is open re-enables quiz shortcuts.
  if (!isMobile) {
    await page.keyboard.press('Shift+L');
    await expect(labsContainer).toBeVisible();
    await page.locator('.q2-question').click();
    await page.keyboard.press('s');
    await expect(sureRadio).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(labsContainer).toBeHidden();
  }

  // Also verify HuntFlow (usePracticeSession) suppresses shortcuts when focused on unit toggle or close button.
  await page.goto('/preview/hunt', {waitUntil: 'networkidle'});
  await page.getByRole('button', {name: /Start 5 questions/}).click();
  const huntFirstOption = page.getByRole('radio', {name: /Fixture option one/});
  await expect(huntFirstOption).toBeVisible();

  await page.getByRole('button', {name: 'Labs'}).click();
  await expect(labsContainer).toBeVisible();
  await siButton.focus();
  await page.keyboard.press('a');
  await page.keyboard.press('1');
  await expect(huntFirstOption).toHaveAttribute('aria-checked', 'false');

  await closeButton.focus();
  await page.keyboard.press('a');
  await page.keyboard.press('1');
  await expect(huntFirstOption).toHaveAttribute('aria-checked', 'false');

  await page.keyboard.press('Escape');
  await expect(labsContainer).toBeHidden();
});

test('ServerMockFlow supports keyboard-only answering, strikeout, mark, clear, navigation, ExamTools Shift+C coexistence, and Settings suppression', async ({page}, info) => {
  await page.goto('/preview/mock?mode=server', {waitUntil: 'networkidle'});
  await expect(page.getByText('Fixture question 1:')).toBeVisible();

  const optA = page.getByRole('radio', {name: /Fixture option one/});
  const optB = page.getByRole('radio', {name: /Fixture option two/});
  const optC = page.getByRole('radio', {name: /Fixture option three/});
  const sureRadio = page.getByRole('radio', {name: /^Sure/});
  const markBtn = page.getByRole('button', {name: /Mark(ed)? for review/});
  const clearBtn = page.getByRole('button', {name: /^Clear/});
  const prevBtn = page.getByRole('button', {name: /^Previous/});
  const nextBtn = page.getByRole('button', {name: /^Next/});

  // Verify aria-keyshortcuts and kbd hints when shortcuts are enabled.
  await expect(optA).toHaveAttribute('aria-keyshortcuts', 'A');
  await expect(sureRadio).toHaveAttribute('aria-keyshortcuts', 'S');
  await expect(markBtn).toHaveAttribute('aria-keyshortcuts', 'm');
  await expect(clearBtn).toHaveAttribute('aria-keyshortcuts', 'x');
  await expect(prevBtn).toHaveAttribute('aria-keyshortcuts', 'p');
  await expect(nextBtn).toHaveAttribute('aria-keyshortcuts', 'n Enter');
  await expect(markBtn.locator('kbd')).toHaveText('M');
  await expect(clearBtn.locator('kbd')).toHaveText('X');
  await expect(prevBtn.locator('kbd')).toHaveText('P');
  await expect(nextBtn.locator('kbd')).toHaveText('N');

  // Verify accessibility of ServerMockFlow with shortcut hints.
  const report = await new AxeBuilder({page}).analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);

  // Select option A with '1', strike out option B with 'Shift+B', rate confidence with 's', mark with 'm'.
  await page.keyboard.press('1');
  await expect(optA).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Shift+B');
  await expect(optB).toHaveAttribute('data-state', 'eliminated');
  await page.keyboard.press('s');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('m');
  await expect(markBtn).toHaveAttribute('aria-pressed', 'true');

  if (info.project.name === 'desktop') {
    await page.screenshot({path: '/tmp/server-mock-shortcuts-desktop.png', fullPage: true});
  }

  // Shift+C toggles ExamTools calculator without eliminating option C.
  const calcBtn = page.getByRole('button', {name: 'Calc', exact: true});
  await page.keyboard.press('Shift+C');
  await expect(calcBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(optC).toHaveAttribute('data-state', 'idle');
  await page.keyboard.press('Escape');
  await expect(calcBtn).toHaveAttribute('aria-pressed', 'false');
  // Closing hands focus back to the trigger (again one frame later), where Enter would reopen the calculator.
  await expect(calcBtn).toBeFocused();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            (document.activeElement as HTMLElement | null)?.blur();
            resolve();
          }),
        );
      }),
  );

  // Clear selection and confidence with 'x'.
  await page.keyboard.press('x');
  await expect(optA).toHaveAttribute('aria-checked', 'false');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');
  await expect(sureRadio).toBeDisabled();

  // Navigate forward with 'n', forward again with 'Enter', and back with 'p'.
  await page.keyboard.press('n');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 3:')).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();

  // Disable shortcuts in Settings and verify single-character shortcuts and hints are suppressed while Enter stays active.
  await page.goto('/preview/settings', {waitUntil: 'networkidle'});
  await page.getByRole('switch', {name: 'Keyboard shortcuts'}).click();
  await expect(page.getByRole('switch', {name: 'Keyboard shortcuts'})).toHaveAttribute('aria-checked', 'false');

  await page.goto('/preview/mock?mode=server', {waitUntil: 'networkidle'});
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(optA).not.toHaveAttribute('aria-keyshortcuts');
  await expect(sureRadio).not.toHaveAttribute('aria-keyshortcuts');
  await expect(markBtn).not.toHaveAttribute('aria-keyshortcuts');
  await expect(clearBtn).not.toHaveAttribute('aria-keyshortcuts');
  await expect(prevBtn).not.toHaveAttribute('aria-keyshortcuts');
  await expect(nextBtn).toHaveAttribute('aria-keyshortcuts', 'Enter');
  await expect(markBtn.locator('kbd')).toHaveCount(0);
  await expect(nextBtn.locator('kbd')).toHaveCount(0);

  await page.keyboard.press('1');
  await page.keyboard.press('m');
  await page.keyboard.press('n');
  await expect(optA).toHaveAttribute('aria-checked', 'false');
  await expect(markBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText('Fixture question 1:')).toBeVisible();

  // Enter still advances to question 2 when single-character shortcuts are disabled.
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();
});

test('MockReviewClient supports J/N and K/P card navigation and respects note editor focus and Settings toggle', async ({page}, info) => {
  await page.goto('/preview/mock-review', {waitUntil: 'networkidle'});
  const cards = page.locator('.mp-review-list > .mp-review-card');
  await expect(cards).toHaveCount(2);

  // J focuses first card, N advances to second card, K returns to first card, P stays at first card.
  await page.keyboard.press('j');
  await expect(cards.nth(0)).toBeFocused();
  await page.keyboard.press('n');
  await expect(cards.nth(1)).toBeFocused();
  await page.keyboard.press('k');
  await expect(cards.nth(0)).toBeFocused();
  await page.keyboard.press('p');
  await expect(cards.nth(0)).toBeFocused();

  if (info.project.name === 'desktop') {
    await page.screenshot({path: '/tmp/mock-review-shortcuts-desktop.png', fullPage: true});
  }

  // Opening QuestionNoteEditor and typing j/n inside the textarea does not steal focus from the editor.
  await cards.nth(0).getByRole('button', {name: /^Note\b/}).click();
  const noteTextarea = cards.nth(0).locator('.mp-note-panel textarea');
  await expect(noteTextarea).toBeVisible();
  await noteTextarea.focus();
  await page.keyboard.press('j');
  await expect(noteTextarea).toBeFocused();

  // Disable shortcuts and verify j/n do not move focus.
  await page.evaluate((k) => window.localStorage.setItem(k, 'false'), STORAGE_KEY);
  await page.goto('/preview/mock-review', {waitUntil: 'networkidle'});
  await expect(cards).toHaveCount(2);
  await page.keyboard.press('j');
  await expect(cards.nth(0)).not.toBeFocused();
});

test('open Sheet dialogs, reading popover, highlight mode, and mobile Calculator Sheet guard background shortcuts and Escape', async ({page}, info) => {
  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  const isMobile = info.project.name === 'mobile';
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});
  const secondOption = page.getByRole('radio', {name: /Fixture option two/});
  await expect(firstOption).toBeVisible();

  // 1. On desktop, open Labs drawer first, then open More actions Sheet.
  const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
  if (!isMobile) {
    await labsTrigger.click();
    await expect(page.getByRole('region', {name: 'Lab values'})).toBeVisible();
  }

  await page.getByRole('button', {name: /^More/}).click();
  const moreSheet = page.getByRole('dialog');
  await expect(moreSheet).toBeVisible();

  // While More sheet is open, review shortcuts, Shift+H, Shift+L, and Shift+C perform no action.
  for (const key of ['1', 'a', 'Shift+B', 'Shift+S', 'Shift+H', 'Shift+C']) {
    await page.keyboard.press(key);
  }
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[data-highlight-mode="true"]')).toHaveCount(0);
  await expect(page.locator('.et-calc-body')).toHaveCount(0);

  // Escape closes ONLY the foreground More sheet and leaves desktop Labs open.
  await page.keyboard.press('Escape');
  await expect(moreSheet).toHaveCount(0);
  if (!isMobile) {
    await expect(page.getByRole('region', {name: 'Lab values'})).toBeVisible();
  }

  // 2. Reading controls popover blocks review shortcuts, Shift+H, Shift+C, and Escape leaves desktop Labs open.
  const readingBtn = page.getByRole('button', {name: 'Reading controls'});
  await readingBtn.click();
  const readingPopover = page.locator('[data-reading-popover="true"]');
  await expect(readingPopover).toBeVisible();

  for (const key of ['1', 'a', 'Shift+B', 'Shift+S', 'Shift+H', 'Shift+C']) {
    await page.keyboard.press(key);
  }
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[data-highlight-mode="true"]')).toHaveCount(0);
  await expect(page.locator('.et-calc-body')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(readingPopover).toHaveCount(0);
  if (!isMobile) {
    await expect(page.getByRole('region', {name: 'Lab values'})).toBeVisible();
  }

  // 3. Stem highlight mode blocks review shortcuts and resolves Escape before ExamTools.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Shift+H');
  const highlightRegion = page.locator('[data-highlight-mode="true"]');
  await expect(highlightRegion).toBeVisible();

  for (const key of ['1', 'a', 'b', 'Shift+B', 'Shift+S', 'Shift+C']) {
    await page.keyboard.press(key);
  }
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(secondOption).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.et-calc-body')).toHaveCount(0);

  // Pressing Escape exits highlight mode without closing desktop Labs.
  await page.keyboard.press('Escape');
  await expect(highlightRegion).toHaveCount(0);
  if (!isMobile) {
    await expect(page.getByRole('region', {name: 'Lab values'})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('region', {name: 'Lab values'})).toBeHidden();
  }

  // 4. On mobile, Calculator Sheet renders data-exam-tool="calculator" and blocks shortcuts on its Close button.
  if (isMobile) {
    await page.getByRole('button', {name: 'Calc', exact: true}).click();
    const calcSheet = page.getByRole('dialog', {name: 'Calculator'});
    await expect(calcSheet).toBeVisible();
    await expect(calcSheet).toHaveAttribute('data-exam-tool', 'calculator');

    const closeBtn = calcSheet.getByRole('button', {name: 'Close', exact: true});
    await closeBtn.focus();
    await expect(closeBtn).toBeFocused();
    for (const key of ['1', 'a', 'b', 'Shift+B', 'Shift+S', 'Shift+H']) {
      await page.keyboard.press(key);
    }
    await expect(page.getByText('Fixture question 1:')).toBeVisible();
    await expect(firstOption).toHaveAttribute('aria-checked', 'false');
    await expect(secondOption).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('[data-highlight-mode="true"]')).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(calcSheet).toBeHidden();
  }
});
