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

test('open <Sheet> modals block background session, highlight, and exam-tool shortcuts in practice, study, hunt, and fallback dialog mode', async ({page}, info) => {
  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});
  const secondOption = page.getByRole('radio', {name: /Fixture option two/});
  const sureRadio = page.getByRole('radio', {name: /^Sure/});
  const highlightBtn = page.getByRole('button', {name: /Highlight/});
  const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
  const calcTrigger = page.getByRole('button', {name: 'Calc', exact: true});
  await expect(firstOption).toBeVisible();

  // On desktop, open Labs first to verify a foreground More <Sheet> blocks background ExamTools Escape/Shift+L/Shift+C.
  const isDesktop = info.project.name === 'desktop';
  if (isDesktop) {
    await page.keyboard.press('Shift+L');
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'true');
  }

  // Open the More actions <Sheet>.
  await page.getByRole('button', {name: /^More/}).click();
  const sheet = page.locator('dialog.q2-more-sheet[open]');
  await expect(sheet).toBeVisible();

  if (isDesktop) {
    await page.screenshot({path: '/tmp/modal-shortcut-guard-more-sheet-desktop.png', fullPage: true});
  }

  // Focus the dialog itself (not a button) so Enter and single-key shortcuts would otherwise leak to background handlers.
  await sheet.evaluate((el) => {
    el.setAttribute('tabindex', '-1');
    (el as HTMLElement).focus();
  });

  for (const key of ['1', '2', 'a', 'b', 'Shift+A', 's', 'u', 'g', 'Enter', 'Shift+H', 'Shift+L', 'Shift+C']) {
    await page.keyboard.press(key);
  }

  await expect(sheet).toBeVisible();
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(secondOption).toHaveAttribute('aria-checked', 'false');
  await expect(firstOption).toHaveAttribute('data-state', 'idle');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');
  await expect(highlightBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(calcTrigger).toHaveAttribute('aria-pressed', 'false');
  if (isDesktop) {
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'true');
  } else {
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'false');
  }

  // Focus remains inside the open sheet.
  expect(
    await page.evaluate(() => {
      const dialog = document.querySelector('dialog.q2-more-sheet[open]');
      return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
    }),
  ).toBe(true);

  // Escape closes only the More sheet (leaving desktop Labs open).
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  if (isDesktop) {
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'true');
    // Now that no <dialog open> is present on desktop, Escape closes Labs and Shift+C toggles Calc.
    await page.keyboard.press('Escape');
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Shift+C');
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Shift+C');
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'false');
  }

  // Verify HuntFlow (usePracticeSession) blocks shortcuts when a native modal <dialog open> is active.
  await page.goto('/preview/hunt', {waitUntil: 'networkidle'});
  await page.getByRole('button', {name: /Start 5 questions/}).click();
  const huntFirst = page.getByRole('radio', {name: /Fixture option one/});
  await expect(huntFirst).toBeVisible();
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.id = 'test-hunt-modal';
    dialog.setAttribute('tabindex', '-1');
    dialog.textContent = 'Modal sheet';
    document.body.appendChild(dialog);
    dialog.showModal();
    dialog.focus();
  });
  const huntDialog = page.locator('#test-hunt-modal[open]');
  await expect(huntDialog).toBeVisible();
  for (const key of ['1', 'a', 'Shift+A', 's', 'Enter', 'Shift+H', 'Shift+L', 'Shift+C']) {
    await page.keyboard.press(key);
  }
  await expect(huntFirst).toHaveAttribute('aria-checked', 'false');
  await expect(huntFirst).toHaveAttribute('data-state', 'idle');
  await page.evaluate(() => {
    const dialog = document.getElementById('test-hunt-modal') as HTMLDialogElement | null;
    dialog?.close();
    dialog?.remove();
  });

  // Verify ServerMockFlow blocks shortcuts when a native modal <dialog open> is active.
  await page.goto('/preview/mock?mode=server', {waitUntil: 'networkidle'});
  const mockFirst = page.getByRole('radio', {name: /Fixture option one/});
  await expect(mockFirst).toBeVisible();
  await page.evaluate(() => {
    const dialog = document.createElement('dialog');
    dialog.id = 'test-mock-modal';
    dialog.setAttribute('tabindex', '-1');
    dialog.textContent = 'Modal sheet';
    document.body.appendChild(dialog);
    dialog.showModal();
    dialog.focus();
  });
  for (const key of ['1', 'a', 'Shift+A', 's', 'm', 'n', 'Enter', 'Shift+H', 'Shift+L', 'Shift+C']) {
    await page.keyboard.press(key);
  }
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(mockFirst).toHaveAttribute('aria-checked', 'false');
  await expect(mockFirst).toHaveAttribute('data-state', 'idle');
  await page.evaluate(() => {
    const dialog = document.getElementById('test-mock-modal') as HTMLDialogElement | null;
    dialog?.close();
    dialog?.remove();
  });

  // Verify fallback modal mode (when HTMLDialogElement.prototype.showModal is unavailable) still blocks shortcuts.
  await page.addInitScript(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  });
  await page.goto('/preview/study', {waitUntil: 'networkidle'});
  await page.getByRole('button', {name: /Test me/}).click();
  const studyFirst = page.getByRole('radio', {name: /Fixture option one/});
  await expect(studyFirst).toBeVisible();
  await page.getByRole('button', {name: /^More/}).click();
  const fallbackSheet = page.locator('dialog.q2-more-sheet[open][aria-modal="true"]');
  await expect(fallbackSheet).toBeVisible();
  for (const key of ['1', 'a', 'Shift+A', 's', 'Shift+H', 'Shift+L', 'Shift+C']) {
    await page.keyboard.press(key);
  }
  await expect(fallbackSheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(fallbackSheet).toHaveCount(0);
  await expect(studyFirst).toHaveAttribute('aria-checked', 'false');
  await expect(studyFirst).toHaveAttribute('data-state', 'idle');
});

test('MockReviewClient keeps focus inside open modal <dialog> when pressing J, K, N, or P', async ({page}, info) => {
  await page.goto('/preview/mock-review', {waitUntil: 'networkidle'});
  const cards = page.locator('.mp-review-list > .mp-review-card');
  await expect(cards).toHaveCount(2);

  if (info.project.name === 'mobile') {
    // Open the real mobile Labs <Sheet> on MockReviewClient and verify J/K/N/P keep focus inside the sheet.
    await page.getByRole('button', {name: 'Labs', exact: true}).click();
    const labsSheet = page.locator('dialog[open][data-exam-tool="labs"]');
    await expect(labsSheet).toBeVisible();
    const closeBtn = labsSheet.getByRole('button', {name: 'Close', exact: true});
    await closeBtn.focus();
    await expect(closeBtn).toBeFocused();

    for (const key of ['j', 'k', 'n', 'p']) {
      await page.keyboard.press(key);
      await expect(closeBtn).toBeFocused();
    }
    await page.keyboard.press('Escape');
    await expect(labsSheet).toHaveCount(0);
  } else {
    // On desktop, open a native modal <dialog> via showModal() and verify J/K/N/P do not pull focus to background cards.
    await page.evaluate(() => {
      const dialog = document.createElement('dialog');
      dialog.id = 'test-mock-review-sheet';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'test-mock-review-sheet-close';
      btn.textContent = 'Close';
      dialog.appendChild(btn);
      document.body.appendChild(dialog);
      dialog.showModal();
      btn.focus();
    });

    const closeBtn = page.locator('#test-mock-review-sheet-close');
    await expect(closeBtn).toBeFocused();
    for (const key of ['j', 'k', 'n', 'p']) {
      await page.keyboard.press(key);
      await expect(closeBtn).toBeFocused();
    }
    await page.evaluate(() => {
      const dialog = document.getElementById('test-mock-review-sheet') as HTMLDialogElement | null;
      dialog?.close();
      dialog?.remove();
    });
  }
});

test('mobile BasicCalculator <Sheet> exposes data-exam-tool="calculator", blocks background shortcuts on Close button, and restores focus on Escape', async ({page}, info) => {
  test.skip(info.project.name !== 'mobile', 'Mobile BasicCalculator Sheet test runs on mobile viewport');

  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});
  const sureRadio = page.getByRole('radio', {name: /^Sure/});
  const highlightBtn = page.getByRole('button', {name: /Highlight/});
  const calcTrigger = page.getByRole('button', {name: 'Calc', exact: true});
  await expect(firstOption).toBeVisible();

  await calcTrigger.click();
  const calcDialog = page.locator('dialog[open][data-exam-tool="calculator"]');
  await expect(calcDialog).toBeVisible();

  await page.screenshot({path: '/tmp/mobile-calculator-sheet-marker.png', fullPage: true});

  const closeBtn = calcDialog.getByRole('button', {name: 'Close', exact: true});
  await closeBtn.focus();
  await expect(closeBtn).toBeFocused();

  // Verify focus on the sheet Close button is recognized as calculator focus.
  expect(
    await page.evaluate(() => Boolean(document.activeElement?.closest('[data-exam-tool="calculator"]'))),
  ).toBe(true);

  for (const key of ['1', 'a', 'Shift+A', 's', 'Shift+B', 'Shift+S', 'Shift+H']) {
    await page.keyboard.press(key);
  }
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(firstOption).toHaveAttribute('data-state', 'idle');
  await expect(sureRadio).toHaveAttribute('aria-checked', 'false');
  await expect(highlightBtn).toHaveAttribute('aria-pressed', 'false');

  // Escape closes the sheet and restores focus to the Calc trigger.
  await page.keyboard.press('Escape');
  await expect(calcDialog).toHaveCount(0);
  await expect(calcTrigger).toBeFocused();
});

test('QuizFlow supports in-set question navigator, Previous button and P shortcut, note/bookmark edits on revisited cards, and >25 item navigator sheet', async ({page}, info) => {
  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  await expect(page.getByText('Fixture question 1:')).toBeVisible();

  // Previous is disabled on the first question of this session.
  const prevBtn = page.getByRole('button', {name: /^Previous/});
  await expect(prevBtn).toBeDisabled();
  await expect(prevBtn).toHaveAttribute('aria-keyshortcuts', 'p');

  // Answer Q1 (8/10) and advance to Q2 (9/10).
  await page.keyboard.press('1');
  await page.keyboard.press('s');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();
  await expect(prevBtn).toBeEnabled();

  // Answer Q2 (9/10).
  await page.keyboard.press('2');
  await page.keyboard.press('u');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByRole('button', {name: /Undo/})).toBeVisible();

  // Jump back to Q1 using the P shortcut: Q1's revealed explanation is restored, and Undo is disabled/hidden because Q2 is the latest answered card.
  await page.keyboard.press('p');
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByRole('button', {name: /Undo/})).toHaveCount(0);

  // Edit bookmark and note on revisited Q1.
  const saveBtn = page.getByRole('button', {name: /Save/});
  await saveBtn.click();
  await expect(saveBtn).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', {name: /^More/}).click();
  const moreDialog = page.getByRole('dialog');
  await moreDialog.getByRole('button', {name: /Add note/}).click();
  const noteInput = moreDialog.locator('textarea');
  await noteInput.fill('Revisited Q1 personal note');
  await moreDialog.getByRole('button', {name: /Save & close/}).click();
  await expect(moreDialog).toHaveCount(0);
  await expect(page.getByText('Revisited Q1 personal note')).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  // Jump forward to Q2 via Next question (Enter) and confirm Undo is back on Q2.
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.getByRole('button', {name: /Undo/})).toBeVisible();

  // Jump back to Q1 via the header navigator trigger and verify bookmark + note persisted.
  const navTrigger = page.getByRole('button', {name: /open question navigator/i});
  await navTrigger.click();
  const navDialog = page.getByRole('dialog', {name: 'Question navigator'});
  await expect(navDialog).toBeVisible();

  // Upcoming Q10 is disabled in the navigator.
  await expect(navDialog.getByRole('button', {name: /Question 10/})).toBeDisabled();

  // Capture desktop & mobile screenshots with the navigator open.
  await page.screenshot({path: `/tmp/quizflow-navigator-${info.project.name}.png`, fullPage: false});

  // Verify accessibility with the navigator open.
  const navAxe = await new AxeBuilder({page}).analyze();
  expect(navAxe.violations.map((v) => v.id)).toEqual([]);

  // Click Question 8 (Q1) in the navigator.
  await navDialog.getByRole('button', {name: /Question 8/}).click();
  await expect(navDialog).toBeHidden();
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(page.getByRole('button', {name: /Save/})).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Revisited Q1 personal note')).toBeVisible();

  // Jump forward to Q2 (Question 9): progress segments are buttons on desktop only,
  // because they are narrower than a 44px touch target on a phone.
  if (info.project.name === 'mobile') {
    await expect(page.locator('.q2-header__seg-btn')).toHaveCount(0);
    await navTrigger.click();
    await navDialog.getByRole('button', {name: /Question 9/}).click();
    await expect(navDialog).toBeHidden();
  } else {
    await page.getByRole('button', {name: /Question 9, answered/}).click();
  }
  await expect(page.getByText('Fixture question 2:')).toBeVisible();

  // Verify >25-item set uses the continuous bar and opens the navigator Sheet with Palette.
  await page.goto('/preview/practice?size=30', {waitUntil: 'networkidle'});
  await expect(page.locator('.q2-header__bar')).toBeVisible();
  await expect(page.locator('.q2-header__segments')).toHaveCount(0);

  // Answer Q1 and advance to Q2.
  await page.keyboard.press('1');
  await page.keyboard.press('s');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();

  // Open the >25 navigator Sheet and jump back to Q1 via Palette.
  await page.getByRole('button', {name: /open question navigator/i}).click();
  const sheetDialog = page.getByRole('dialog', {name: 'Question navigator'});
  await expect(sheetDialog).toBeVisible();
  await expect(sheetDialog.locator('.mp-palette')).toBeVisible();
  await expect(sheetDialog.getByRole('button', {name: /Question 30,/})).toBeDisabled();
  await sheetDialog.getByRole('button', {name: /Question 1,/}).click();
  await expect(sheetDialog).toBeHidden();
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
});

test('QuizFlow isolates 1 Hz stopwatch ticks in FocusHeader and keeps useReviewShortcuts keydown listener stable', async ({page}, info) => {
  await page.addInitScript(() => {
    const origAdd = window.addEventListener.bind(window);
    const origRemove = window.removeEventListener.bind(window);
    let keydownAdds = 0;
    let keydownRemoves = 0;
    window.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'keydown') keydownAdds += 1;
      return origAdd(type, listener, options);
    }) as typeof window.addEventListener;
    window.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
      if (type === 'keydown') keydownRemoves += 1;
      return origRemove(type, listener, options);
    }) as typeof window.removeEventListener;
    (window as unknown as Record<string, () => {adds: number; removes: number}>).__getKeydownChurn = () => ({
      adds: keydownAdds,
      removes: keydownRemoves,
    });
  });

  await page.goto('/preview/practice', {waitUntil: 'networkidle'});
  const timerPill = page.locator('.q2-header__timer');
  await expect(timerPill).toBeVisible();

  const beforeTicks = await page.evaluate(() => (window as unknown as Record<string, () => {adds: number; removes: number}>).__getKeydownChurn());

  // Wait for at least two 1-second stopwatch ticks and verify the pill advances without rebinding window keydown listeners.
  await expect.poll(async () => {
    const text = (await timerPill.textContent())?.trim() ?? '';
    const match = /^(\d+)s$/.exec(text);
    return match ? Number(match[1]) : 0;
  }, {timeout: 5000}).toBeGreaterThanOrEqual(2);

  const afterTicks = await page.evaluate(() => (window as unknown as Record<string, () => {adds: number; removes: number}>).__getKeydownChurn());
  expect(afterTicks).toEqual(beforeTicks);

  // Selecting an option + confidence via shortcuts must not rebind the window keydown listener.
  await page.keyboard.press('1');
  await expect(page.getByRole('radio', {name: /Fixture option one/})).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('s');
  await expect(page.getByRole('radio', {name: /^Sure/})).toHaveAttribute('aria-checked', 'true');
  const afterInteractions = await page.evaluate(() => (window as unknown as Record<string, () => {adds: number; removes: number}>).__getKeydownChurn());
  expect(afterInteractions).toEqual(beforeTicks);

  // Toggling Timer off/on in Reading Controls hides and restores the pill without losing accumulated time or rebinding keydown.
  await page.getByRole('button', {name: /Reading controls/i}).click();
  const timerGroup = page.getByRole('radiogroup', {name: 'Timer'});
  await timerGroup.getByRole('radio', {name: 'Off'}).click();
  await expect(timerPill).toHaveCount(0);
  await page.waitForTimeout(1200);
  await timerGroup.getByRole('radio', {name: 'On'}).click();
  await expect(timerPill).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  const afterToggle = await page.evaluate(() => (window as unknown as Record<string, () => {adds: number; removes: number}>).__getKeydownChurn());
  expect(afterToggle).toEqual(beforeTicks);

  // Capture active stopwatch screenshot for visual verification.
  await page.screenshot({path: `/tmp/stopwatch-active-${info.project.name}.png`, fullPage: false});

  // Submitting freezes the header pill and renders the reveal pace badge.
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await expect(page.locator('.q2-pace-badge')).toBeVisible();
  const frozenText = (await timerPill.textContent())?.trim();
  await page.waitForTimeout(1500);
  expect((await timerPill.textContent())?.trim()).toBe(frozenText);

  // Undoing resets the stopwatch pill to 0s and resumes ticking.
  await page.keyboard.press('z');
  await expect(page.locator('.q2-action-banner').getByText('Last answer undone. Choose again.')).toBeVisible();
  await expect.poll(async () => {
    const text = (await timerPill.textContent())?.trim() ?? '';
    const match = /^(\d+)s$/.exec(text);
    return match ? Number(match[1]) : 999;
  }, {timeout: 3000}).toBeLessThanOrEqual(1);

  // Answer Q1, advance to Q2, accumulate >=2s on Q2, jump back to Q1 and forward to Q2, and confirm Q2's draft time is restored.
  await page.keyboard.press('1');
  await page.keyboard.press('s');
  await page.keyboard.press('Enter');
  await expect(page.locator('.student-reveal__verdict')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();

  await expect.poll(async () => {
    const text = (await timerPill.textContent())?.trim() ?? '';
    const match = /^(\d+)s$/.exec(text);
    return match ? Number(match[1]) : 0;
  }, {timeout: 5000}).toBeGreaterThanOrEqual(2);

  await page.keyboard.press('p');
  await expect(page.getByText('Fixture question 1:')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Fixture question 2:')).toBeVisible();
  await expect.poll(async () => {
    const text = (await timerPill.textContent())?.trim() ?? '';
    const match = /^(\d+)s$/.exec(text);
    return match ? Number(match[1]) : 0;
  }, {timeout: 3000}).toBeGreaterThanOrEqual(2);
});
