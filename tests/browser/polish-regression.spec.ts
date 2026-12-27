import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('quiz & study reveal polish regressions (1280x800)', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('practice reveal: zero ringedWrong console errors, sure-but-wrong ring only on wrong option, and legible Enter badge', async ({page}) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/preview/practice');

    // Before selection: the primary button is disabled (labelled "Choose an answer"); Enter badge must still have legible contrast (not solid white).
    const checkBtn = page.locator('.student-sticky .ui-btn--primary').first();
    await expect(checkBtn).toHaveAccessibleName(/Choose an answer/);
    await expect(checkBtn).toBeDisabled();
    const disabledKbd = checkBtn.locator('.mp-kbd--btn');
    await expect(disabledKbd).toBeVisible();
    const disabledStyles = await disabledKbd.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {bg: cs.backgroundColor, color: cs.color, opacity: Number(cs.opacity)};
    });
    expect(disabledStyles.bg).not.toBe('rgb(255, 255, 255)');
    expect(disabledStyles.bg).not.toBe(disabledStyles.color);
    expect(disabledStyles.opacity).toBeGreaterThanOrEqual(0.85);

    // Pick wrong option (Option A; preview answer key is index 1 = Option B) and confidence "Sure".
    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: /Sure/}).click();

    // Enabled primary button: Enter badge must not be white-on-white.
    await expect(checkBtn).toHaveAccessibleName(/Check answer/);
    await expect(checkBtn).toBeEnabled();
    const enabledStyles = await disabledKbd.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {bg: cs.backgroundColor, color: cs.color, opacity: Number(cs.opacity)};
    });
    expect(enabledStyles.bg).not.toBe('rgb(255, 255, 255)');
    expect(enabledStyles.bg).not.toBe(enabledStyles.color);
    expect(enabledStyles.opacity).toBeGreaterThanOrEqual(0.85);

    await checkBtn.click();

    // Wait for reveal: Option A is wrong + ringedWrong, Option B is correct (not ringed), C/D are dimmed (not ringed).
    const wrongOption = page.locator('.ui-option[data-state="wrong"]');
    await expect(wrongOption).toBeVisible();
    await expect(wrongOption).toHaveAttribute('data-ringed-wrong', 'true');
    const wrongBoxShadow = await wrongOption.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(wrongBoxShadow).not.toBe('none');

    const correctOption = page.locator('.ui-option[data-state="correct"]');
    await expect(correctOption).toBeVisible();
    await expect(correctOption).not.toHaveAttribute('data-ringed-wrong', 'true');

    for (const dimmed of await page.locator('.ui-option[data-state="dimmed"]').all()) {
      await expect(dimmed).not.toHaveAttribute('data-ringed-wrong', 'true');
    }

    // Enter badge on Next button after reveal must also be legible.
    const nextKbd = page.locator('.student-sticky .ui-btn--primary .mp-kbd--btn');
    await expect(nextKbd).toBeVisible();
    const nextStyles = await nextKbd.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {bg: cs.backgroundColor, color: cs.color, opacity: Number(cs.opacity)};
    });
    expect(nextStyles.bg).not.toBe('rgb(255, 255, 255)');
    expect(nextStyles.bg).not.toBe(nextStyles.color);

    // Zero React invalid-DOM-prop errors for ringedWrong.
    expect(consoleErrors.filter((e) => /ringedWrong/i.test(e))).toEqual([]);
  });

  test('study reveal: MissPicker clears .student-sticky without overlap and zero ringedWrong errors', async ({page}) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/preview/study');
    await page.getByRole('button', {name: /Test me/}).click();

    // Pick wrong option (Option A) and Sure confidence, then Check answer.
    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: /Sure/}).click();
    await page.getByRole('button', {name: 'Check answer'}).click();

    const missPicker = page.locator('.q2-miss');
    await expect(missPicker).toBeVisible();

    // Scroll to bottom so MissPicker is positioned above the sticky footer.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    const missBox = await missPicker.boundingBox();
    const stickyBox = await page.locator('.student-sticky').boundingBox();
    expect(missBox).not.toBeNull();
    expect(stickyBox).not.toBeNull();
    expect(missBox!.y + missBox!.height).toBeLessThanOrEqual(stickyBox!.y);

    // Verify all miss-reason chips are unobstructed above the sticky bar.
    for (const chip of await missPicker.locator('.q2-miss__chip').all()) {
      const chipBox = await chip.boundingBox();
      expect(chipBox).not.toBeNull();
      expect(chipBox!.y + chipBox!.height).toBeLessThanOrEqual(stickyBox!.y);
    }

    expect(consoleErrors.filter((e) => /ringedWrong/i.test(e))).toEqual([]);
  });
});

test('mobile viewport below 960px keeps .mp-kbd hidden', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/preview/practice');
  await expect(page.locator('.mp-kbd--btn')).toBeHidden();
});

test.describe('bulk import review unchecked row contrast', () => {
  const SAMPLE_ANKI_TSV = [
    'Brachial plexus injury\tErb-Duchenne palsy affects C5-C6 upper trunk causing waiter tip deformity.',
    'Cardiac output regulation\tFrank-Starling mechanism increases stroke volume with increased venous return.',
    'Nephrotic syndrome\tHeavy proteinuria >3.5g/day, hypoalbuminemia, edema, and hyperlipidemia.',
  ].join('\n');

  for (const theme of ['light', 'dark'] as const) {
    test(`unchecked BulkImportReview rows pass color-contrast in ${theme} theme`, async ({page}) => {
      await page.goto('/preview/log');
      await page.evaluate((nextTheme) => {
        document.documentElement.setAttribute('data-theme', nextTheme);
      }, theme);

      await page.getByRole('tab', {name: 'Anki deck'}).click();
      await page.locator('#anki-import-file').setInputFiles({
        name: 'sample-traps.tsv',
        mimeType: 'text/tab-separated-values',
        buffer: Buffer.from(SAMPLE_ANKI_TSV, 'utf8'),
      });

      const review = page.locator('.rd-bulk-review');
      await expect(review).toBeVisible();

      const checkboxes = review.locator('.rd-bulk-check input[type="checkbox"]');
      await expect(checkboxes).toHaveCount(3);

      // Keep the first row selected and uncheck the remaining rows so both active and muted rows are verified.
      if (!(await checkboxes.nth(0).isChecked())) {
        await checkboxes.nth(0).check();
      }
      for (const index of [1, 2]) {
        if (await checkboxes.nth(index).isChecked()) {
          await checkboxes.nth(index).uncheck();
        }
      }

      const mutedRows = review.locator('.rd-bulk-item--muted');
      await expect(mutedRows).toHaveCount(2);

      const mutedStyle = await mutedRows.first().evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          opacity: Number(cs.opacity),
          borderTopStyle: cs.borderTopStyle,
        };
      });
      expect(mutedStyle.opacity).toBe(1);
      expect(mutedStyle.borderTopStyle).toBe('dashed');

      const disabledSelect = mutedRows.first().locator('.rd-bulk-select').first();
      await expect(disabledSelect).toBeDisabled();
      const disabledCursor = await disabledSelect.evaluate((el) => getComputedStyle(el).cursor);
      expect(disabledCursor).toBe('not-allowed');

      const axeReport = await new AxeBuilder({page})
        .include('.rd-bulk-review')
        .withRules(['color-contrast'])
        .analyze();
      expect(axeReport.violations).toEqual([]);
    });
  }
});

test('ConceptExplorer matrix cells meet 24x24px minimum target size with zero overlap', async ({page}) => {
  for (const route of ['/preview/bank-subject', '/kit']) {
    await page.goto(route);
    const matrices = page.locator('.concepts__matrix');
    const matrixCount = await matrices.count();
    expect(matrixCount, `${route} should render at least one .concepts__matrix`).toBeGreaterThan(0);

    for (let m = 0; m < matrixCount; m += 1) {
      const cells = matrices.nth(m).locator('.concepts__cell');
      const cellCount = await cells.count();
      expect(cellCount, `${route} matrix #${m} should contain .concepts__cell buttons`).toBeGreaterThan(0);

      const boxes: Array<{x: number; y: number; width: number; height: number}> = [];
      for (let i = 0; i < cellCount; i += 1) {
        const cell = cells.nth(i);
        if (!(await cell.isVisible())) continue;
        const box = await cell.boundingBox();
        expect(box, `${route} matrix #${m} cell #${i} should have a bounding box`).not.toBeNull();
        expect(box!.width, `${route} matrix #${m} cell #${i} width >= 24px`).toBeGreaterThanOrEqual(24);
        expect(box!.height, `${route} matrix #${m} cell #${i} height >= 24px`).toBeGreaterThanOrEqual(24);
        boxes.push(box!);
      }

      expect(boxes.length, `${route} matrix #${m} should have visible cells`).toBeGreaterThan(0);

      for (let i = 0; i < boxes.length; i += 1) {
        const a = boxes[i];
        for (let j = i + 1; j < boxes.length; j += 1) {
          const b = boxes[j];
          const overlapsX = a.x < b.x + b.width && b.x < a.x + a.width;
          const overlapsY = a.y < b.y + b.height && b.y < a.y + a.height;
          expect(overlapsX && overlapsY, `${route} matrix #${m} cells #${i} and #${j} must not overlap`).toBe(false);
        }
      }
    }
  }
});

test('ConceptExplorer inspector Open link exposes descriptive accessible name and updates on cell selection', async ({page}) => {
  for (const route of ['/preview/bank-subject', '/kit']) {
    await page.goto(route);
    const frames = page.locator('.concepts__map-frame');
    const frameCount = await frames.count();
    expect(frameCount, `${route} should render at least one .concepts__map-frame`).toBeGreaterThan(0);

    for (let f = 0; f < frameCount; f += 1) {
      const frame = frames.nth(f);
      const titleEl = frame.locator('.concept-inspector__title');
      const openLink = frame.locator('.concept-inspector__open');

      await expect(titleEl).toBeVisible();
      await expect(openLink).toBeVisible();

      const initialTitle = ((await titleEl.textContent()) ?? '').trim();
      expect(initialTitle.length, `${route} frame #${f} should display an initial concept title`).toBeGreaterThan(0);
      await expect(openLink).toHaveText('Open');
      await expect(openLink).toHaveAttribute('aria-label', `Open ${initialTitle}`);
      await expect(openLink).toHaveAccessibleName(`Open ${initialTitle}`);

      const unselectedCell = frame.locator('.concepts__cell[aria-pressed="false"]').first();
      if ((await unselectedCell.count()) > 0) {
        await unselectedCell.click();
        await expect(titleEl).not.toHaveText(initialTitle);
        const nextTitle = ((await titleEl.textContent()) ?? '').trim();
        expect(nextTitle.length, `${route} frame #${f} should display the newly selected concept title`).toBeGreaterThan(0);
        expect(nextTitle).not.toBe(initialTitle);
        await expect(openLink).toHaveText('Open');
        await expect(openLink).toHaveAttribute('aria-label', `Open ${nextTitle}`);
        await expect(openLink).toHaveAccessibleName(`Open ${nextTitle}`);
      }
    }
  }
});

test.describe('unified sticky footer and overflow sheet', () => {
  for (const width of [360, 390]) {
    test(`mobile ${width}px post-reveal: single-row metadata, 44px controls, grouped More sheet, and MissPicker clearance`, async ({page}) => {
      await page.setViewportSize({width, height: 844});
      await page.goto('/preview/study');
      await page.getByRole('button', {name: /Test me/}).click();
      await page.getByRole('radio', {name: /Fixture option one/}).click();
      await page.getByRole('radio', {name: /Sure/}).click();
      await page.getByRole('button', {name: 'Check answer'}).click();

      const meta = page.locator('.q2-sticky__meta');
      await expect(meta).toBeVisible();
      const metaBox = await meta.boundingBox();
      expect(metaBox).not.toBeNull();
      // Single unwrapped 44px row (allow slight subpixel rounding, never 2-row wrapped >= 72px).
      expect(metaBox!.height).toBeLessThanOrEqual(52);

      const undoBtn = page.getByRole('button', {name: 'Undo'});
      const moreBtn = page.getByRole('button', {name: 'More options'});
      await expect(undoBtn).toBeVisible();
      await expect(moreBtn).toBeVisible();

      const undoBox = await undoBtn.boundingBox();
      const moreBox = await moreBtn.boundingBox();
      expect(undoBox!.height).toBeGreaterThanOrEqual(44);
      expect(moreBox!.height).toBeGreaterThanOrEqual(44);
      // Undo and More sit on the same horizontal row.
      expect(Math.abs(undoBox!.y - moreBox!.y)).toBeLessThanOrEqual(2);

      // ResizeObserver publishes --sticky-footer-h on the session container.
      const measuredVar = await page.evaluate(() =>
        getComputedStyle(document.querySelector('.student-main') ?? document.documentElement)
          .getPropertyValue('--sticky-footer-h')
          .trim(),
      );
      expect(measuredVar).toMatch(/^\d+px$/);

      // MissPicker clears the sticky footer without overlap when scrolled to bottom.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const missBox = await page.locator('.q2-miss').boundingBox();
      const stickyBox = await page.locator('.student-sticky').boundingBox();
      expect(missBox).not.toBeNull();
      expect(stickyBox).not.toBeNull();
      expect(missBox!.y + missBox!.height).toBeLessThanOrEqual(stickyBox!.y);

      // Open More sheet: verify two groups and >= 44px row heights.
      await moreBtn.click();
      const dialog = page.getByRole('dialog', {name: 'More options'});
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', {name: 'Card info'})).toBeVisible();
      await expect(dialog.getByRole('heading', {name: 'Queue actions'})).toBeVisible();

      for (const row of await dialog.locator('.q2-more-sheet__row').all()) {
        const box = await row.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }

      // Escape closes sheet and restores focus to More button.
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(moreBtn).toBeFocused();
    });
  }

  test('Undo and More stay on screen on a 320px phone with a wide system font', async ({page}) => {
    await page.setViewportSize({width: 320, height: 844});
    await page.goto('/preview/study');
    // The app uses the device font; extra spacing stands in for the widest ones.
    await page.addStyleTag({content: '.q2-sticky__meta {letter-spacing: 0.06em}'});
    await page.getByRole('button', {name: /Test me/}).click();
    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: /Sure/}).click();
    await page.getByRole('button', {name: 'Check answer'}).click();
    await expect(page.locator('.q2-sticky__due-text')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const more = page.getByRole('button', {name: 'More options'});
    const box = await more.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    expect((await page.locator('.q2-sticky__meta').boundingBox())!.height).toBeLessThanOrEqual(52);
    await more.click();
    await expect(page.getByRole('dialog', {name: 'More options'})).toBeVisible();
  });

  test('desktop 1280px renders accurate kbd badges across read, pre-reveal, and post-reveal states', async ({page}) => {
    await page.setViewportSize({width: 1280, height: 800});
    await page.goto('/preview/study');

    // Study read phase: Space on primary, B on Skip today, Shift+S on Pause card inside More sheet.
    await expect(page.locator('.q2-sticky__btn .mp-kbd--btn')).toHaveText('Space');
    await page.getByRole('button', {name: 'More options'}).click();
    let dialog = page.getByRole('dialog', {name: 'More options'});
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Skip today'}).locator('.mp-kbd')).toHaveText('B');
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Pause card'}).locator('.mp-kbd')).toHaveText('Shift+S');
    await page.keyboard.press('Escape');

    // Study test (pre-reveal) phase: Enter on primary, Shift+B on Skip today, Shift+S on Pause card.
    await page.getByRole('button', {name: /Test me/}).click();
    await expect(page.locator('.q2-sticky__btn .mp-kbd--btn')).toHaveText('Enter');
    await page.getByRole('button', {name: 'More options'}).click();
    dialog = page.getByRole('dialog', {name: 'More options'});
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Skip today'}).locator('.mp-kbd')).toHaveText('Shift+B');
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Pause card'}).locator('.mp-kbd')).toHaveText('Shift+S');
    await page.keyboard.press('Escape');

    // Study post-reveal phase: Z on Undo, Enter on primary, B on Skip today, Shift+S on Pause card.
    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: /Sure/}).click();
    await page.getByRole('button', {name: 'Check answer'}).click();

    await expect(page.locator('.q2-sticky__link', {hasText: 'Undo'}).locator('.mp-kbd')).toHaveText('Z');
    await expect(page.locator('.q2-sticky__btn .mp-kbd--btn')).toHaveText('Enter');
    await page.getByRole('button', {name: 'More options'}).click();
    dialog = page.getByRole('dialog', {name: 'More options'});
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Skip today'}).locator('.mp-kbd')).toHaveText('B');
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Pause card'}).locator('.mp-kbd')).toHaveText('Shift+S');
  });

  test('dark mode renders var(--surface) (#171A21) on .student-sticky', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/preview/study');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const bg = await page.locator('.student-sticky').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(23, 26, 33)');
  });
});

/** Skip and pause live in the footer's More options sheet. */
async function queueAction(page: Page, label: 'Skip today' | 'Pause card') {
  await page.getByRole('button', {name: 'More options'}).click();
  await page.getByRole('dialog', {name: 'More options'}).getByRole('button', {name: new RegExp(label)}).click();
}

async function expectQueueLabels(page: Page) {
  await page.getByRole('button', {name: 'More options'}).click();
  const dialog = page.getByRole('dialog', {name: 'More options'});
  await expect(dialog.getByRole('button', {name: /Skip today/})).toBeVisible();
  await expect(dialog.getByRole('button', {name: /Pause card/})).toBeVisible();
  await expect(dialog.getByText(/^(Bury|Suspend)$/)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
}

test.describe('plain-language skip/pause labels and inline undo banner', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('practice: Skip today and Pause card show inline undo banner, restore on Undo, and auto-clear on submit or dismiss', async ({page}) => {
    await page.goto('/preview/practice');

    await expectQueueLabels(page);

    // 1. Skip today advances to Question 2 and shows inline banner with Undo.
    await expect(page.getByText('Fixture question 1:')).toBeVisible();
    await queueAction(page, 'Skip today');
    await expect(page.getByText('Fixture question 2:')).toBeVisible();
    const banner = page.locator('.q2-action-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Skipped until tomorrow.');
    await expect(banner.getByRole('button', {name: 'Undo'})).toBeVisible();

    // Clicking Undo restores Question 1.
    await banner.getByRole('button', {name: 'Undo'}).click();
    await expect(page.getByText('Fixture question 1:')).toBeVisible();
    await expect(banner).toContainText('Card restored.');

    // Dismissing clears the banner.
    await banner.getByRole('button', {name: 'Dismiss notification'}).click();
    await expect(banner).toHaveCount(0);

    // 2. Shift+S Pause card advances to Question 2 and shows Card paused. + Undo + Paused cards link.
    await page.keyboard.press('Shift+S');
    await expect(page.getByText('Fixture question 2:')).toBeVisible();
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Card paused.');
    await expect(banner.getByRole('link', {name: 'Paused cards'})).toHaveAttribute('href', '/settings/paused');

    // Clicking Undo restores Question 1.
    await banner.getByRole('button', {name: 'Undo'}).click();
    await expect(page.getByText('Fixture question 1:')).toBeVisible();

    // 3. Banner auto-clears once the student submits an answer on the next card.
    await queueAction(page, 'Skip today');
    await expect(page.getByText('Fixture question 2:')).toBeVisible();
    await expect(banner).toBeVisible();
    await page.getByRole('radio', {name: /Fixture option two/}).click();
    await page.getByRole('radio', {name: /Sure/}).click();
    await page.getByRole('button', {name: /Check answer/}).click();
    await expect(page.locator('.student-reveal__verdict')).toBeVisible();
    await expect(banner).toHaveCount(0);
  });

  test('study: Skip today and Pause card show inline undo banner and restore cleanly', async ({page}) => {
    await page.goto('/preview/study');

    await expectQueueLabels(page);

    // Skip today from read mode advances to next study card with inline banner.
    await queueAction(page, 'Skip today');
    await expect(page.getByRole('heading', {name: 'Fixture concept B'})).toBeVisible();
    const banner = page.locator('.q2-action-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Skipped until tomorrow.');

    // Undo restores the first study card.
    await banner.getByRole('button', {name: 'Undo'}).click();
    await expect(page.getByRole('heading', {name: 'Fixture concept B'})).toHaveCount(0);
    await expect(banner).toContainText('Card restored.');

    // Pause card advances and includes Paused cards link.
    await queueAction(page, 'Pause card');
    await expect(page.getByRole('heading', {name: 'Fixture concept B'})).toBeVisible();
    await expect(banner).toContainText('Card paused.');
    await expect(banner.getByRole('link', {name: 'Paused cards'})).toHaveAttribute('href', '/settings/paused');

    // Undo restores cleanly.
    await banner.getByRole('button', {name: 'Undo'}).click();
    await expect(page.getByRole('heading', {name: 'Fixture concept B'})).toHaveCount(0);
  });

  test('paused cards screen uses consistent Paused cards and Resume copy', async ({page}) => {
    await page.goto('/preview/paused');
    await expect(page.getByRole('heading', {name: 'Paused cards'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Resume'}).first()).toBeVisible();
    await expect(page.getByText(/Un-suspend/i)).toHaveCount(0);
    await expect(page.getByText(/Suspended questions/i)).toHaveCount(0);
  });
});

test.describe('LogFlow Step 2 omits Anki deck tab and Step 1 hides Log source tabs while editing an active draft', () => {
  test('Step 1 keeps Anki deck tab fresh, Step 2 shows only One by one and Bulk import, Edit details hides Log source tabs, and Discard restores them', async ({page}) => {
    await page.goto('/preview/log');

    // Fresh Step 1 shows Log source tabs (Grand test and Anki deck).
    const logSourceTabs = page.getByRole('tablist', {name: 'Log source'});
    await expect(logSourceTabs).toBeVisible();
    await expect(logSourceTabs.getByRole('tab')).toHaveCount(2);
    await expect(logSourceTabs.getByRole('tab', {name: 'Grand test'})).toBeVisible();
    await expect(logSourceTabs.getByRole('tab', {name: 'Anki deck'})).toBeVisible();

    // Complete Step 1 to enter Step 2.
    await page.getByRole('radio', {name: 'Marrow'}).click();
    await page.locator('#log-test-name').fill('Marrow GT 14');
    await page.getByRole('button', {name: 'Next: mark the questions you missed'}).click();

    // Step 2 Entry method renders only One by one and Bulk import.
    const entryTabs = page.getByRole('tablist', {name: 'Entry method'});
    await expect(entryTabs).toBeVisible();
    await expect(entryTabs.getByRole('tab')).toHaveCount(2);
    await expect(entryTabs.getByRole('tab', {name: 'One by one'})).toBeVisible();
    await expect(entryTabs.getByRole('tab', {name: 'Bulk import'})).toBeVisible();
    await expect(entryTabs.getByRole('tab', {name: 'Anki deck'})).toHaveCount(0);

    // Done button starts disabled and enables once a trap is added.
    const doneBtn = page.getByRole('button', {name: 'Done'});
    await expect(doneBtn).toBeDisabled();
    await page.locator('#concept-search').fill('Fixture concept');
    await page.locator('#concept-results [role="option"]').first().click();
    await expect(doneBtn).toBeEnabled();

    // Clicking Edit details returns to Step 1 with Log source tabs hidden while gtId is active.
    await page.getByRole('button', {name: 'Edit details'}).click();
    await expect(page.getByRole('tablist', {name: 'Log source'})).toHaveCount(0);
    await expect(page.getByRole('button', {name: 'Save details and continue'})).toBeVisible();

    // Saving details returns to Step 2 with the same active draft.
    await page.getByRole('button', {name: 'Save details and continue'}).click();
    await expect(page.getByRole('tablist', {name: 'Entry method'})).toBeVisible();

    // Discarding the draft returns to a fresh Step 1 with both Log source tabs available again.
    await page.getByRole('button', {name: 'Discard draft'}).click();
    await page.locator('dialog').getByRole('button', {name: 'Discard draft'}).click();
    await expect(page.getByRole('tablist', {name: 'Log source'})).toBeVisible();
    await expect(page.getByRole('tablist', {name: 'Log source'}).getByRole('tab', {name: 'Anki deck'})).toBeVisible();
  });
});

test.describe('pointer-aware touch targets and planner measure cap', () => {
  for (const viewport of [
    {width: 360, height: 780},
    {width: 390, height: 844},
  ]) {
    test(`mobile ${viewport.width}x${viewport.height}: 44px touch targets and zero horizontal overflow across affected routes`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'Mobile touch-target contract runs on the mobile project');
      await page.setViewportSize(viewport);

      const compactRoutes = ['/preview/settings', '/preview/log', '/preview/bank-subject', '/kit'];
      for (const route of compactRoutes) {
        await page.goto(route);
        const items = page.locator('.ui-segmented--compact .ui-segmented__item');
        const count = await items.count();
        expect(count, `${route} should render compact SegmentedTabs items`).toBeGreaterThan(0);

        let visibleCount = 0;
        for (let i = 0; i < count; i += 1) {
          const item = items.nth(i);
          if (!(await item.isVisible())) continue;
          visibleCount += 1;
          const box = await item.boundingBox();
          expect(box, `${route} compact item #${i} should have a bounding box`).not.toBeNull();
          expect(box!.width, `${route} compact item #${i} width >= 44px`).toBeGreaterThanOrEqual(44);
          expect(box!.height, `${route} compact item #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
        }
        expect(visibleCount, `${route} should have visible compact SegmentedTabs items`).toBeGreaterThan(0);

        if (route === '/preview/settings') {
          const select = page.locator('.rd-set-select').first();
          await expect(select).toBeVisible();
          const selectBox = await select.boundingBox();
          expect(selectBox).not.toBeNull();
          expect(selectBox!.height, '/preview/settings .rd-set-select height >= 44px').toBeGreaterThanOrEqual(44);
        }

        if (route !== '/kit') {
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(overflow, `${route} at ${viewport.width}px should have zero horizontal overflow`).toBeLessThanOrEqual(0);
        }
      }

      // Mark sheet (/preview/progress): exam toggles & priority subject links >= 44px tall, zero overflow.
      await page.goto('/preview/progress');
      const plannerBtns = page.locator('.planner-segmented__btn');
      const plannerBtnCount = await plannerBtns.count();
      expect(plannerBtnCount, '/preview/progress should render .planner-segmented__btn').toBeGreaterThan(0);
      for (let i = 0; i < plannerBtnCount; i += 1) {
        const box = await plannerBtns.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height, `.planner-segmented__btn #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
      }

      const subjectLinks = page.locator('.ms2-planner__subject-link');
      const subjectLinkCount = await subjectLinks.count();
      expect(subjectLinkCount, '/preview/progress should render .ms2-planner__subject-link').toBeGreaterThan(0);
      for (let i = 0; i < subjectLinkCount; i += 1) {
        const box = await subjectLinks.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height, `.ms2-planner__subject-link #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
      }

      const progressOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(progressOverflow, `/preview/progress at ${viewport.width}px should have zero horizontal overflow`).toBeLessThanOrEqual(0);

      // Traps (/preview/traps): Delete test buttons >= 44px tall, zero overflow.
      await page.goto('/preview/traps');
      const deleteBtns = page.locator('.mt2-row-delete');
      const deleteBtnCount = await deleteBtns.count();
      expect(deleteBtnCount, '/preview/traps should render .mt2-row-delete').toBeGreaterThan(0);
      for (let i = 0; i < deleteBtnCount; i += 1) {
        const box = await deleteBtns.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height, `.mt2-row-delete #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
      }

      const trapsOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(trapsOverflow, `/preview/traps at ${viewport.width}px should have zero horizontal overflow`).toBeLessThanOrEqual(0);
    });
  }

  for (const viewport of [
    {width: 1280, height: 800},
    {width: 1440, height: 900},
  ]) {
    test(`desktop ${viewport.width}x${viewport.height}: compact SegmentedTabs stay 32px tall and planner note caps at 65ch`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Desktop fine-pointer contract runs on the desktop project');
      await page.setViewportSize(viewport);

      await page.goto('/preview/settings');
      const compactItems = page.locator('.ui-segmented--compact .ui-segmented__item');
      const count = await compactItems.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i += 1) {
        const item = compactItems.nth(i);
        if (!(await item.isVisible())) continue;
        const box = await item.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height, `desktop compact item #${i} remains 32px tall`).toBeCloseTo(32, 0);
      }

      await page.goto('/preview/progress');
      const note = page.locator('.ms2-planner__note').first();
      await expect(note).toBeVisible();
      const noteMeasure = await note.evaluate((el) => {
        const cs = getComputedStyle(el);
        const probe = document.createElement('span');
        probe.style.position = 'absolute';
        probe.style.visibility = 'hidden';
        probe.style.width = '65ch';
        probe.style.font = cs.font;
        probe.style.letterSpacing = cs.letterSpacing;
        el.parentElement?.appendChild(probe);
        const capPx = probe.getBoundingClientRect().width;
        probe.remove();
        return {
          renderedWidth: el.getBoundingClientRect().width,
          capPx,
        };
      });
      expect(
        noteMeasure.renderedWidth,
        `.ms2-planner__note width (${noteMeasure.renderedWidth}px) should not exceed 65ch (${noteMeasure.capPx}px)`,
      ).toBeLessThanOrEqual(noteMeasure.capPx + 1);
    });
  }
});
