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

      const disabledSelect = mutedRows.first().locator('.rd-bulk-field--select select').first();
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

test('ConceptExplorer matrix cells meet 44x44px minimum target size with zero overlap', async ({page}) => {
  for (const route of ['/preview/bank-subject', '/kit']) {
    await page.goto(route);
    const matrices = page.locator('.concepts__matrix');
    const matrixCount = await matrices.count();
    expect(matrixCount, `${route} should render at least one .concepts__matrix`).toBeGreaterThan(0);

    for (let m = 0; m < matrixCount; m += 1) {
      const cells = matrices.nth(m).locator('.concepts__cell');
      const cellCount = await cells.count();
      expect(cellCount, `${route} matrix #${m} should contain .concepts__cell buttons`).toBeGreaterThan(0);

      // Measure every cell in one step: a font or image loading between separate reads would
      // compare positions from two different layouts.
      const boxes = await cells.evaluateAll((nodes) =>
        nodes
          .filter((node) => (node as HTMLElement).checkVisibility({visibilityProperty: true}))
          .map((node) => {
            const {x, y, width, height} = node.getBoundingClientRect();
            return {x, y, width, height};
          }),
      );
      for (const [i, box] of boxes.entries()) {
        expect(box.width, `${route} matrix #${m} cell #${i} width >= 44px`).toBeGreaterThanOrEqual(44);
        expect(box.height, `${route} matrix #${m} cell #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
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
          const select = page.locator('.rd-set-exam-date .ui-input');
          await expect(select).toBeVisible();
          const selectBox = await select.boundingBox();
          expect(selectBox).not.toBeNull();
          expect(selectBox!.height, '/preview/settings exam date height >= 44px').toBeGreaterThanOrEqual(44);

          // Expand Study time & reminders so all three .rd-switch controls (including Send daily study reminders) are visible.
          const remindersToggle = page.getByRole('button', {name: /Study time & reminders/});
          await expect(remindersToggle).toBeVisible();
          await remindersToggle.click();

          const switches = page.locator('.rd-switch');
          const switchCount = await switches.count();
          expect(switchCount, '/preview/settings should render all 3 .rd-switch toggles').toBeGreaterThanOrEqual(3);
          for (let i = 0; i < switchCount; i += 1) {
            const sw = switches.nth(i);
            await expect(sw, `/preview/settings .rd-switch #${i} should be visible`).toBeVisible();
            const swBox = await sw.boundingBox();
            expect(swBox, `/preview/settings .rd-switch #${i} should have a bounding box`).not.toBeNull();
            expect(swBox!.width, `/preview/settings .rd-switch #${i} width >= 46px`).toBeGreaterThanOrEqual(46);
            expect(swBox!.height, `/preview/settings .rd-switch #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
          }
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
      const plannerBtns = page.locator('.planner-exam-field .ui-segmented__item');
      const plannerBtnCount = await plannerBtns.count();
      expect(plannerBtnCount, '/preview/progress should render the exam toggle').toBeGreaterThan(0);
      for (let i = 0; i < plannerBtnCount; i += 1) {
        const box = await plannerBtns.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height, `exam toggle #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
      }

      const subjectLinks = page.locator('.ms2-planner__priority-row > .ms2-planner__subject-link');
      const subjectLinkCount = await subjectLinks.count();
      expect(subjectLinkCount, '/preview/progress should render full-row .ms2-planner__subject-link').toBeGreaterThan(0);
      for (let i = 0; i < subjectLinkCount; i += 1) {
        const link = subjectLinks.nth(i);
        const rowBox = await page.locator('.ms2-planner__priority-row').nth(i).boundingBox();
        const box = await link.boundingBox();
        expect(box).not.toBeNull();
        expect(rowBox).not.toBeNull();
        expect(box!.height, `.ms2-planner__subject-link #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
        expect(
          Math.abs(box!.width - rowBox!.width),
          `.ms2-planner__subject-link #${i} should span full row width`,
        ).toBeLessThanOrEqual(2);

        const nameBox = await link.locator('.ms2-planner__subject-name').boundingBox();
        const reasonBox = await link.locator('.ms2-planner__subject-reason').boundingBox();
        expect(nameBox).not.toBeNull();
        expect(reasonBox).not.toBeNull();
        const verticalGap = reasonBox!.y - (nameBox!.y + nameBox!.height);
        expect(
          verticalGap,
          `.ms2-planner__priority-row #${i} subject/reason gap (${verticalGap.toFixed(1)}px) should stay compact`,
        ).toBeGreaterThanOrEqual(0);
        expect(
          verticalGap,
          `.ms2-planner__priority-row #${i} subject/reason gap (${verticalGap.toFixed(1)}px) should not inflate`,
        ).toBeLessThanOrEqual(6);
      }

      // CountdownPlanner mobile week grid: switch to Light weekdays so 120 min heavy days and
      // 45 min standard days are both rendered, then assert single-line labels and border hierarchy.
      await page.locator('.ms2-planner__presets .ui-chip', {hasText: 'Light weekdays'}).click();
      const dayMetrics = await page.evaluate(() => {
        const cells = Array.from(document.querySelectorAll<HTMLElement>('.ms2-planner__day-cell'));
        return cells.map((cell) => {
          const minEl = cell.querySelector<HTMLElement>('.ms2-planner__day-min');
          const style = getComputedStyle(cell);
          const minStyle = minEl ? getComputedStyle(minEl) : null;
          const range = document.createRange();
          let minLineCount = 0;
          if (minEl) {
            range.selectNodeContents(minEl);
            minLineCount = range.getClientRects().length;
          }
          return {
            heavy: cell.dataset.heavy === 'true',
            rest: cell.dataset.rest === 'true',
            selected: cell.dataset.selected === 'true',
            overflowX: cell.scrollWidth - cell.clientWidth,
            borderTopWidth: parseFloat(style.borderTopWidth),
            borderTopColor: style.borderTopColor,
            minLineCount,
            minWhiteSpace: minStyle?.whiteSpace ?? '',
          };
        });
      });
      expect(dayMetrics.length, '/preview/progress should render 7 weekday cells').toBe(7);
      for (const [idx, cell] of dayMetrics.entries()) {
        expect(cell.minLineCount, `day cell #${idx} duration should stay on a single line`).toBe(1);
        expect(cell.minWhiteSpace, `day cell #${idx} duration should be nowrap`).toBe('nowrap');
        expect(cell.overflowX, `day cell #${idx} should not overflow horizontally`).toBeLessThanOrEqual(1);
      }
      const standardDay = dayMetrics.find((c) => !c.heavy && !c.rest && !c.selected);
      const heavyDay = dayMetrics.find((c) => c.heavy && !c.rest && !c.selected);
      expect(standardDay, 'Light weekdays should render a standard study day').toBeDefined();
      expect(heavyDay, 'Light weekdays should render a heavy study day (>= 90 min)').toBeDefined();
      expect(
        heavyDay!.borderTopWidth,
        'heavy day top border should be thicker than standard day',
      ).toBeGreaterThan(standardDay!.borderTopWidth);
      expect(
        heavyDay!.borderTopColor,
        'heavy day top border color should differ from standard day',
      ).not.toBe(standardDay!.borderTopColor);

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

      // Bank (/preview/bank & /preview/bank?tab=saved): .ui-chip--compact >= 44px tall, zero overflow.
      for (const bankRoute of ['/preview/bank', '/preview/bank?tab=saved']) {
        await page.goto(bankRoute);
        const chips = page.locator('.ui-chip--compact');
        // The saved tab is downloaded separately, so wait for it before counting.
        await expect(chips.first(), `${bankRoute} should render .ui-chip--compact chips`).toBeVisible();
        const chipCount = await chips.count();
        let visibleChips = 0;
        for (let i = 0; i < chipCount; i += 1) {
          const chip = chips.nth(i);
          if (!(await chip.isVisible())) continue;
          visibleChips += 1;
          const box = await chip.boundingBox();
          expect(box, `${bankRoute} .ui-chip--compact #${i} should have a bounding box`).not.toBeNull();
          expect(box!.height, `${bankRoute} .ui-chip--compact #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
        }
        expect(visibleChips, `${bankRoute} should have visible .ui-chip--compact chips`).toBeGreaterThan(0);
        const bankOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(bankOverflow, `${bankRoute} at ${viewport.width}px should have zero horizontal overflow`).toBeLessThanOrEqual(0);
      }

      // Mock review (/preview/mock-review): .q2-others__toggle >= 44px tall, zero overflow.
      await page.goto('/preview/mock-review');
      const distractorToggles = page.locator('.q2-others__toggle');
      const toggleCount = await distractorToggles.count();
      expect(toggleCount, '/preview/mock-review should render .q2-others__toggle').toBeGreaterThan(0);
      for (let i = 0; i < toggleCount; i += 1) {
        const toggle = distractorToggles.nth(i);
        if (!(await toggle.isVisible())) continue;
        const box = await toggle.boundingBox();
        expect(box, `/preview/mock-review .q2-others__toggle #${i} should have a bounding box`).not.toBeNull();
        expect(box!.height, `/preview/mock-review .q2-others__toggle #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
      }
      const mockReviewOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(
        mockReviewOverflow,
        `/preview/mock-review at ${viewport.width}px should have zero horizontal overflow`,
      ).toBeLessThanOrEqual(0);

      // Support (/preview/support): .support-footer-link >= 44px tall, zero overflow.
      await page.goto('/preview/support');
      const footerLink = page.locator('.support-footer-link');
      await expect(footerLink).toBeVisible();
      const footerBox = await footerLink.boundingBox();
      expect(footerBox, '/preview/support .support-footer-link should have a bounding box').not.toBeNull();
      expect(footerBox!.height, '/preview/support .support-footer-link height >= 44px').toBeGreaterThanOrEqual(44);
      const supportOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(
        supportOverflow,
        `/preview/support at ${viewport.width}px should have zero horizontal overflow`,
      ).toBeLessThanOrEqual(0);
    });
  }

  for (const viewport of [
    {width: 1280, height: 800},
    {width: 1440, height: 900},
  ]) {
    test(`desktop ${viewport.width}x${viewport.height}: compact SegmentedTabs stay 32px tall, compact chips stay 36px, switches stay 46x28px, and planner note caps at 65ch`, async ({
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

      const desktopSwitches = page.locator('.rd-switch__track');
      const desktopSwitchCount = await desktopSwitches.count();
      expect(desktopSwitchCount).toBeGreaterThan(0);
      for (let i = 0; i < desktopSwitchCount; i += 1) {
        const box = await desktopSwitches.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.width, `desktop .rd-switch__track #${i} remains 46px wide`).toBeCloseTo(46, 0);
        expect(box!.height, `desktop .rd-switch__track #${i} remains 28px tall`).toBeCloseTo(28, 0);
      }

      await page.goto('/preview/bank');
      const desktopCompactChips = page.locator('.ui-chip--compact');
      const desktopChipCount = await desktopCompactChips.count();
      expect(desktopChipCount).toBeGreaterThan(0);
      for (let i = 0; i < desktopChipCount; i += 1) {
        const chip = desktopCompactChips.nth(i);
        if (!(await chip.isVisible())) continue;
        const box = await chip.boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height, `desktop .ui-chip--compact #${i} remains 36px tall`).toBeCloseTo(36, 0);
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

test.describe('log screen sticky footer focus clearance (WCAG 2.4.11)', () => {
  for (const viewport of [
    {width: 375, height: 667},
    {width: 390, height: 844},
  ]) {
    test(`mobile ${viewport.width}x${viewport.height}: keyboard Tab and Shift+Tab keep every log form control visible above .rd-log-sticky and .ui-nav`, async ({page}) => {
      await page.setViewportSize(viewport);
      await page.goto('/preview/log');

      // Verify --sticky-footer-h is measured and scroll-padding-bottom reserves --nav-h + --sticky-footer-h + --space-4.
      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.style.getPropertyValue('--sticky-footer-h').trim()),
        )
        .toMatch(/^\d+px$/);

      const step1Metrics = await page.evaluate(() => {
        const root = document.documentElement;
        const styles = getComputedStyle(root);
        const stickyEl = document.querySelector('.rd-log-sticky');
        return {
          stickyVar: root.style.getPropertyValue('--sticky-footer-h').trim(),
          stickyH: stickyEl ? Math.ceil(stickyEl.getBoundingClientRect().height) : 0,
          navH: Number.parseFloat(styles.getPropertyValue('--nav-h')),
          space4: Number.parseFloat(styles.getPropertyValue('--space-4')),
          scrollPadding: Number.parseFloat(styles.scrollPaddingBottom),
        };
      });
      expect(step1Metrics.stickyH).toBeGreaterThan(0);
      expect(step1Metrics.navH).toBe(56);
      expect(step1Metrics.stickyVar).toBe(`${step1Metrics.stickyH}px`);
      expect(step1Metrics.scrollPadding).toBeGreaterThanOrEqual(
        step1Metrics.navH + step1Metrics.stickyH + step1Metrics.space4 - 1,
      );

      // Switching to the Anki tab unmounts .rd-log-sticky and cleans up --sticky-footer-h.
      await page.getByRole('tab', {name: 'Anki deck'}).click();
      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.style.getPropertyValue('--sticky-footer-h').trim()),
        )
        .toBe('');
      await page.getByRole('tab', {name: 'Grand test'}).click();
      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.style.getPropertyValue('--sticky-footer-h').trim()),
        )
        .toBe(`${step1Metrics.stickyH}px`);

      // Select Other platform and expand both Date and Score disclosures to maximize form height.
      await page.getByRole('radio', {name: 'Other'}).click();
      await expect(page.locator('#log-platform-name')).toBeVisible();

      const dateToggle = page.locator('button.rd-log-row', {hasText: 'Date'});
      await dateToggle.click();
      await expect(dateToggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('#log-next-on')).toBeVisible();

      const scoreToggle = page.locator('button.rd-log-row', {hasText: 'Score'});
      await scoreToggle.click();
      await expect(scoreToggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.locator('#log-answered')).toBeVisible();
      await expect(page.locator('#log-flagged')).toBeVisible();

      const assertFocusedControlNotObscured = async (direction: 'forward' | 'backward') => {
        const check = await page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null;
          if (!active) return {inFormAboveSticky: false as const, key: ''};
          const form = active.closest('form');
          const inSticky = Boolean(active.closest('.rd-log-sticky'));
          if (!form || inSticky) return {inFormAboveSticky: false as const, key: active.id || active.tagName};

          const rect = active.getBoundingClientRect();
          const stickyEl = document.querySelector('.rd-log-sticky');
          const navEl = document.querySelector('.ui-nav');
          const stickyRect = stickyEl?.getBoundingClientRect() ?? null;
          const navRect = navEl?.getBoundingClientRect() ?? null;

          const overlayTop = Math.min(
            stickyRect && stickyRect.height > 0 ? stickyRect.top : window.innerHeight,
            navRect && navRect.height > 0 ? navRect.top : window.innerHeight,
          );

          // Sample 3 horizontal points along the vertical center of the control to verify zero full occlusion.
          const centerY = Math.min(Math.max(rect.top + rect.height / 2, 1), window.innerHeight - 1);
          const sampleXs = [
            rect.left + rect.width * 0.25,
            rect.left + rect.width * 0.5,
            rect.left + rect.width * 0.75,
          ].map((x) => Math.min(Math.max(x, 1), window.innerWidth - 1));

          const hitStates = sampleXs.map((x) => {
            const topEl = document.elementFromPoint(x, centerY);
            const blockedByOverlay = Boolean(topEl?.closest('.rd-log-sticky, .ui-nav'));
            return {x, y: centerY, blockedByOverlay};
          });

          const key = active.id || `${active.tagName.toLowerCase()}:${(active.textContent ?? '').trim().slice(0, 24)}`;
          return {
            inFormAboveSticky: true as const,
            key,
            rectBottom: rect.bottom,
            rectTop: rect.top,
            overlayTop,
            allPointsBlocked: hitStates.every((h) => h.blockedByOverlay),
            anyPointBlocked: hitStates.some((h) => h.blockedByOverlay),
          };
        });

        if (!check.inFormAboveSticky) return null;

        expect(
          check.rectBottom,
          `${direction} focus on ${check.key} bottom (${check.rectBottom}) must sit above sticky/nav overlay top (${check.overlayTop})`,
        ).toBeLessThanOrEqual(check.overlayTop + 1);
        expect(
          check.rectTop,
          `${direction} focus on ${check.key} top (${check.rectTop}) must be within viewport`,
        ).toBeGreaterThanOrEqual(0);
        expect(
          check.allPointsBlocked,
          `${direction} focus on ${check.key} must not be fully obscured by .rd-log-sticky or .ui-nav`,
        ).toBe(false);
        expect(
          check.anyPointBlocked,
          `${direction} focus on ${check.key} center hit points must not be blocked by .rd-log-sticky or .ui-nav`,
        ).toBe(false);

        return check.key;
      };

      const expectedKeys = [
        'log-platform-name',
        'log-test-name',
        'log-taken-on',
        'log-next-on',
        'log-answered',
        'log-flagged',
      ];

      // Start from the Other platform radio and Tab forward through every control in the form.
      await page.getByRole('radio', {name: 'Other'}).focus();
      const forwardSeen = new Set<string>();
      for (let step = 0; step < 50; step += 1) {
        await page.keyboard.press('Tab');
        const key = await assertFocusedControlNotObscured('forward');
        if (key) {
          forwardSeen.add(key);
        } else if (forwardSeen.has('log-flagged')) {
          break;
        }
      }

      for (const expected of expectedKeys) {
        expect(forwardSeen.has(expected), `forward Tab should visit #${expected}`).toBe(true);
      }
      expect(
        [...forwardSeen].some((k) => k.startsWith('button:Score')),
        'forward Tab should visit Score disclosure button',
      ).toBe(true);

      // Now Shift+Tab backward from the bottom of the form back up to the top controls.
      const backwardSeen = new Set<string>();
      for (let step = 0; step < 50; step += 1) {
        await page.keyboard.press('Shift+Tab');
        const key = await assertFocusedControlNotObscured('backward');
        if (key) {
          backwardSeen.add(key);
        }
        if (backwardSeen.has('log-platform-name') && key === 'button:Other') {
          break;
        }
      }

      for (const expected of expectedKeys) {
        expect(backwardSeen.has(expected), `backward Shift+Tab should visit #${expected}`).toBe(true);
      }
      expect(
        [...backwardSeen].some((k) => k.startsWith('button:Score')),
        'backward Shift+Tab should visit Score disclosure button',
      ).toBe(true);
    });

    test(`mobile ${viewport.width}x${viewport.height}: Step 2 updates --sticky-footer-h when hint expands .rd-log-sticky and keeps controls unobstructed`, async ({page}) => {
      await page.setViewportSize(viewport);
      await page.goto('/preview/log');

      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.style.getPropertyValue('--sticky-footer-h').trim()),
        )
        .toMatch(/^\d+px$/);
      const step1StickyH = await page.evaluate(() => {
        const el = document.querySelector('.rd-log-sticky');
        return el ? Math.ceil(el.getBoundingClientRect().height) : 0;
      });

      // Advance to Step 2 where .rd-log-done-hint expands .rd-log-sticky above the Done button.
      await page.getByRole('radio', {name: 'Marrow'}).click();
      await page.getByRole('button', {name: /Next: mark the questions you missed/i}).click();
      await expect(page.getByText('Step 2 of 2')).toBeVisible();
      await expect(page.locator('.rd-log-done-hint')).toBeVisible();

      await expect
        .poll(() =>
          page.evaluate(() => {
            const stickyEl = document.querySelector('.rd-log-sticky');
            const measured = stickyEl ? Math.ceil(stickyEl.getBoundingClientRect().height) : 0;
            const cssVar = document.documentElement.style.getPropertyValue('--sticky-footer-h').trim();
            return measured > 0 && cssVar === `${measured}px` ? measured : 0;
          }),
        )
        .toBeGreaterThan(step1StickyH);

      const step2Metrics = await page.evaluate(() => {
        const root = document.documentElement;
        const styles = getComputedStyle(root);
        const stickyEl = document.querySelector('.rd-log-sticky');
        return {
          stickyVar: root.style.getPropertyValue('--sticky-footer-h').trim(),
          stickyH: stickyEl ? Math.ceil(stickyEl.getBoundingClientRect().height) : 0,
          navH: Number.parseFloat(styles.getPropertyValue('--nav-h')),
          space4: Number.parseFloat(styles.getPropertyValue('--space-4')),
          scrollPadding: Number.parseFloat(styles.scrollPaddingBottom),
        };
      });
      expect(step2Metrics.stickyH).toBeGreaterThan(step1StickyH);
      expect(step2Metrics.stickyVar).toBe(`${step2Metrics.stickyH}px`);
      expect(step2Metrics.scrollPadding).toBeGreaterThanOrEqual(
        step2Metrics.navH + step2Metrics.stickyH + step2Metrics.space4 - 1,
      );

      // Expand optional Step 2 fields (Question no. and Key looks wrong) to push controls toward the sticky bar.
      await page.locator('.student-more > summary').click();
      await expect(page.getByRole('button', {name: 'Key looks wrong'})).toBeVisible();

      const assertStep2FocusUnobstructed = async (direction: 'forward' | 'backward') => {
        const check = await page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null;
          if (!active) return {inLogAboveSticky: false as const, key: ''};
          const inLog = Boolean(active.closest('.rd-log-form'));
          const inSticky = Boolean(active.closest('.rd-log-sticky'));
          if (!inLog || inSticky) return {inLogAboveSticky: false as const, key: active.id || active.tagName};

          const rect = active.getBoundingClientRect();
          const stickyEl = document.querySelector('.rd-log-sticky');
          const navEl = document.querySelector('.ui-nav');
          const stickyRect = stickyEl?.getBoundingClientRect() ?? null;
          const navRect = navEl?.getBoundingClientRect() ?? null;
          const overlayTop = Math.min(
            stickyRect && stickyRect.height > 0 ? stickyRect.top : window.innerHeight,
            navRect && navRect.height > 0 ? navRect.top : window.innerHeight,
          );

          const centerY = Math.min(Math.max(rect.top + rect.height / 2, 1), window.innerHeight - 1);
          const sampleXs = [
            rect.left + rect.width * 0.25,
            rect.left + rect.width * 0.5,
            rect.left + rect.width * 0.75,
          ].map((x) => Math.min(Math.max(x, 1), window.innerWidth - 1));

          const hitStates = sampleXs.map((x) => {
            const topEl = document.elementFromPoint(x, centerY);
            const blockedByOverlay = Boolean(topEl?.closest('.rd-log-sticky, .ui-nav'));
            return {blockedByOverlay};
          });

          const key = active.id || `${active.tagName.toLowerCase()}:${(active.textContent ?? '').trim().slice(0, 24)}`;
          return {
            inLogAboveSticky: true as const,
            key,
            rectBottom: rect.bottom,
            rectTop: rect.top,
            overlayTop,
            anyPointBlocked: hitStates.some((h) => h.blockedByOverlay),
          };
        });

        if (!check.inLogAboveSticky) return null;

        expect(
          check.rectBottom,
          `${direction} Step 2 focus on ${check.key} bottom (${check.rectBottom}) must sit above sticky/nav overlay top (${check.overlayTop})`,
        ).toBeLessThanOrEqual(check.overlayTop + 1);
        expect(
          check.rectTop,
          `${direction} Step 2 focus on ${check.key} top (${check.rectTop}) must be within viewport`,
        ).toBeGreaterThanOrEqual(0);
        expect(
          check.anyPointBlocked,
          `${direction} Step 2 focus on ${check.key} must not be blocked by .rd-log-sticky or .ui-nav`,
        ).toBe(false);
        return check.key;
      };

      await page.locator('#concept-search').focus();
      const step2Forward = new Set<string>();
      for (let step = 0; step < 20; step += 1) {
        await page.keyboard.press('Tab');
        const key = await assertStep2FocusUnobstructed('forward');
        if (key) {
          step2Forward.add(key);
        }
        if (step2Forward.has('button:Key looks wrong')) break;
      }
      expect(step2Forward.has('button:Key looks wrong'), 'forward Tab in Step 2 should reach Key looks wrong').toBe(true);

      // Shift+Tab back up to #concept-search and verify clearance.
      const step2Backward = new Set<string>();
      for (let step = 0; step < 20; step += 1) {
        await page.keyboard.press('Shift+Tab');
        const key = await assertStep2FocusUnobstructed('backward');
        if (key) {
          step2Backward.add(key);
        }
        if (key === 'concept-search') break;
      }
      expect(step2Backward.has('concept-search'), 'backward Shift+Tab in Step 2 should reach #concept-search').toBe(true);

      // Switch to Bulk import, enter a topic to enable Match concepts, and Tab to it to verify clearance above the expanded sticky footer.
      await page.getByRole('tab', {name: 'Bulk import'}).click();
      const bulkTextarea = page.locator('#gt-bulk-textarea');
      await expect(bulkTextarea).toBeVisible();
      await bulkTextarea.fill('Wenckebach block');
      await page.keyboard.press('Tab');
      const matchBtnKey = await assertStep2FocusUnobstructed('forward');
      expect(matchBtnKey, 'Tab from #gt-bulk-textarea should focus Match concepts above .rd-log-sticky').toBe(
        'button:Match concepts',
      );
    });
  }

  test('desktop 1280x800 restores base scroll-padding-bottom when .rd-log-sticky is static', async ({page}) => {
    await page.setViewportSize({width: 1280, height: 800});
    await page.goto('/preview/log');
    const desktopScrollPadding = await page.evaluate(() =>
      Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom),
    );
    expect(desktopScrollPadding).toBe(16);
  });
});

test.describe('tablet & desktop StudentAppBar container alignment', () => {
  const REDESIGNED_ROUTES = [
    {name: 'Home', path: '/preview/today', contentSelector: '.h2-home'},
    {name: 'Mark sheet', path: '/preview/progress', contentSelector: '.ms2'},
    {name: 'My tests', path: '/preview/traps', contentSelector: '.mt2'},
    {name: 'Settings', path: '/preview/settings', contentSelector: '.rd-set-wrap'},
    {name: 'Log a miss', path: '/preview/log', contentSelector: '.rd-log-form'},
    {name: 'Guide', path: '/preview/guide', contentSelector: '.guide'},
    {name: 'Questions', path: '/preview/bank', contentSelector: '.rd-bank-head'},
  ] as const;

  const measureAlignment = async (page: Page, contentSelector: string) =>
    page.evaluate((selector) => {
      const inner = document.querySelector<HTMLElement>('.student-bar .ui-appbar__inner');
      const content = document.querySelector<HTMLElement>(selector);
      if (!inner || !content) return null;
      const innerRect = inner.getBoundingClientRect();
      const innerCs = getComputedStyle(inner);
      const barLeft = innerRect.left + parseFloat(innerCs.paddingLeft);
      const barRight = innerRect.right - parseFloat(innerCs.paddingRight);
      const contentRect = content.getBoundingClientRect();
      return {
        barLeft,
        barRight,
        contentLeft: contentRect.left,
        contentRight: contentRect.right,
        contentWidth: contentRect.width,
        leftDelta: Math.abs(barLeft - contentRect.left),
        rightDelta: Math.abs(barRight - contentRect.right),
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    }, contentSelector);

  for (const width of [768, 900, 960]) {
    test(`0px StudentAppBar inset delta across redesigned routes at ${width}px`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      const widths = new Map<string, number>();

      for (const route of REDESIGNED_ROUTES) {
        await page.goto(route.path);
        const m = await measureAlignment(page, route.contentSelector);
        expect(m, `${route.name} (${route.path}) should render .student-bar and ${route.contentSelector}`).not.toBeNull();
        expect(m!.leftDelta, `${route.name} @ ${width}px left delta (${m!.barLeft} vs ${m!.contentLeft})`).toBeLessThanOrEqual(0.5);
        expect(m!.rightDelta, `${route.name} @ ${width}px right delta (${m!.barRight} vs ${m!.contentRight})`).toBeLessThanOrEqual(0.5);
        expect(m!.scrollWidth, `${route.name} @ ${width}px horizontal overflow`).toBeLessThanOrEqual(m!.clientWidth);
        widths.set(route.path, m!.contentWidth);
      }

      if (width < 960) {
        // Peer narrow tabs (Questions, Mark sheet, My tests) share identical tablet width (>560px).
        const bankWidth = widths.get('/preview/bank')!;
        const progressWidth = widths.get('/preview/progress')!;
        const trapsWidth = widths.get('/preview/traps')!;
        expect(bankWidth).toBeGreaterThan(700);
        expect(Math.abs(bankWidth - progressWidth)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(bankWidth - trapsWidth)).toBeLessThanOrEqual(0.5);
      }
    });
  }

  for (const vp of [
    {label: '390px mobile', width: 390, height: 844},
    {label: '1280px desktop', width: 1280, height: 800},
  ]) {
    test(`no horizontal overflow across redesigned routes and /kit at ${vp.label}`, async ({page}) => {
      await page.setViewportSize({width: vp.width, height: vp.height});
      for (const route of [...REDESIGNED_ROUTES.map((r) => r.path), '/kit']) {
        await page.goto(route);
        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(metrics.scrollWidth, `${route} @ ${vp.label} overflowed`).toBeLessThanOrEqual(metrics.clientWidth);
      }
    });
  }
});

test.describe('exam-tools shell layout, footer clearance, header chrome, and unit SegmentedTabs', () => {
  for (const width of [960, 1440]) {
    test(`desktop ${width}x900 keeps single-column study and mock content > 520px wide when Lab values drawer opens`, async ({page}) => {
      await page.setViewportSize({width, height: 900});

      // Study read phase
      await page.goto('/preview/study');
      await page.getByRole('button', {name: 'Labs'}).click();
      await expect(page.getByRole('region', {name: 'Lab values'})).toBeVisible();

      const studyMetrics = await page.evaluate(() => {
        const stack = document.querySelector('main.student-main > .student-stack');
        const header = document.querySelector('.q2-header');
        return {
          contentWidth: stack ? stack.getBoundingClientRect().width : 0,
          headerOverflow: header ? header.scrollWidth - header.clientWidth : 0,
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(studyMetrics.contentWidth).toBeGreaterThan(520);
      expect(studyMetrics.headerOverflow).toBeLessThanOrEqual(0);
      expect(studyMetrics.docOverflow).toBeLessThanOrEqual(0);

      // Mock active phase
      await page.goto('/preview/mock?mode=server');
      await page.getByRole('button', {name: 'Labs'}).click();
      await expect(page.getByRole('region', {name: 'Lab values'})).toBeVisible();

      const mockMetrics = await page.evaluate(() => {
        const card = document.querySelector('.mp-mock-shell__main');
        return {
          contentWidth: card ? card.getBoundingClientRect().width : 0,
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(mockMetrics.contentWidth).toBeGreaterThan(520);
      expect(mockMetrics.docOverflow).toBeLessThanOrEqual(0);
    });
  }

  for (const viewport of [
    {width: 1280, height: 800},
    {width: 1440, height: 900},
  ]) {
    test(`desktop ${viewport.width}x${viewport.height} docked Calculator drawer has zero overlap with stem, options, sticky footer, and mock review filters`, async ({page}) => {
      await page.setViewportSize(viewport);
      await page.goto('/preview/practice');
      await page.getByRole('button', {name: 'Calc', exact: true}).click();

      const calc = page.getByRole('region', {name: 'Calculator'});
      await expect(calc).toBeVisible();

      const boxes = await page.evaluate(() => {
        const drawer = document.querySelector('aside.et-drawer[data-exam-tool="calculator"]')!.getBoundingClientRect();
        const stem = document.querySelector('.q2-stem')?.getBoundingClientRect();
        const options = document.querySelector('[role="radiogroup"]')?.getBoundingClientRect();
        const sticky = document.querySelector('.q2-sticky')!.getBoundingClientRect();
        const btn = document.querySelector('.q2-sticky__btn')!.getBoundingClientRect();
        const intersects = (a: DOMRect, b: DOMRect) =>
          Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return {
          drawerWidth: Math.round(drawer.width),
          drawerRight: Math.round(drawer.right),
          viewportWidth: window.innerWidth,
          overlapStem: stem ? intersects(drawer, stem) : 0,
          overlapOptions: options ? intersects(drawer, options) : 0,
          overlapSticky: intersects(drawer, sticky),
          overlapBtn: intersects(drawer, btn),
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(boxes.drawerWidth).toBe(340);
      expect(boxes.drawerRight).toBe(boxes.viewportWidth);
      expect(boxes.overlapStem).toBe(0);
      expect(boxes.overlapOptions).toBe(0);
      expect(boxes.overlapSticky).toBe(0);
      expect(boxes.overlapBtn).toBe(0);
      expect(boxes.docOverflow).toBeLessThanOrEqual(0);

      // Verify /preview/mock-review also shifts cleanly left with zero overlap on filters and stem.
      await page.goto('/preview/mock-review');
      await page.getByRole('button', {name: 'Calc', exact: true}).click();
      await expect(page.getByRole('region', {name: 'Calculator'})).toBeVisible();

      const reviewBoxes = await page.evaluate(() => {
        const drawer = document.querySelector('aside.et-drawer[data-exam-tool="calculator"]')!.getBoundingClientRect();
        const filters = document.querySelector('.mp-review-filters')?.getBoundingClientRect();
        const stem = document.querySelector('.q2-stem')?.getBoundingClientRect();
        const intersects = (a: DOMRect, b: DOMRect) =>
          Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
          Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return {
          drawerWidth: Math.round(drawer.width),
          overlapFilters: filters ? intersects(drawer, filters) : 0,
          overlapStem: stem ? intersects(drawer, stem) : 0,
          docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(reviewBoxes.drawerWidth).toBe(340);
      expect(reviewBoxes.overlapFilters).toBe(0);
      expect(reviewBoxes.overlapStem).toBe(0);
      expect(reviewBoxes.docOverflow).toBeLessThanOrEqual(0);
    });
  }

  test('360x780 mobile practice header has zero trigger overlap, 44px touch targets, > 3px segments, and matched Aa/Labs/Calc chrome', async ({page}) => {
    await page.setViewportSize({width: 360, height: 780});
    await page.goto('/preview/practice');

    const mobile = await page.evaluate(() => {
      const readingTrigger = document.querySelector('.q2-reading__trigger')!.getBoundingClientRect();
      const readingBadge = document.querySelector('.q2-reading__badge')!;
      const readingBadgeRect = readingBadge.getBoundingClientRect();
      const triggers = Array.from(document.querySelectorAll('.et-trigger'));
      const labsRect = triggers[0]!.getBoundingClientRect();
      const calcRect = triggers[1]!.getBoundingClientRect();
      const badgeStyle = getComputedStyle(readingBadge);
      const labsStyle = getComputedStyle(triggers[0]!);
      const segs = Array.from(document.querySelectorAll('.q2-header__seg')).map(
        (el) => el.getBoundingClientRect().width,
      );
      return {
        readingTrigger,
        readingBadgeRect,
        labsRect,
        calcRect,
        badgeBg: badgeStyle.backgroundColor,
        labsBg: labsStyle.backgroundColor,
        badgeBorder: badgeStyle.borderColor,
        labsBorder: labsStyle.borderColor,
        minSegWidth: Math.min(...segs),
        docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    expect(mobile.readingTrigger.width).toBeGreaterThanOrEqual(44);
    expect(mobile.readingTrigger.height).toBeGreaterThanOrEqual(44);
    expect(mobile.labsRect.width).toBeGreaterThanOrEqual(44);
    expect(mobile.labsRect.height).toBeGreaterThanOrEqual(44);
    expect(mobile.calcRect.width).toBeGreaterThanOrEqual(44);
    expect(mobile.calcRect.height).toBeGreaterThanOrEqual(44);
    // Positive gap (zero overlap) between Aa, Labs, and Calc
    expect(mobile.labsRect.left - mobile.readingTrigger.right).toBeGreaterThan(0);
    expect(mobile.calcRect.left - mobile.labsRect.right).toBeGreaterThan(0);
    // Matched visual height and surface/border tokens
    expect(Math.abs(mobile.readingBadgeRect.height - mobile.labsRect.height)).toBeLessThanOrEqual(0.5);
    expect(mobile.badgeBg).toBe(mobile.labsBg);
    expect(mobile.badgeBorder).toBe(mobile.labsBorder);
    // Progress segments stay wider than 3px with zero horizontal overflow
    expect(mobile.minSegWidth).toBeGreaterThan(3);
    expect(mobile.docOverflow).toBeLessThanOrEqual(0);
  });

  test('LabReferencePanel renders Conventional/SI via SegmentedTabs radiogroup with keyboard arrow navigation', async ({page}) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto('/preview/practice');
    await page.getByRole('button', {name: 'Labs'}).click();

    const drawer = page.getByRole('region', {name: 'Lab values'});
    await expect(drawer).toBeVisible();

    const unitGroup = drawer.getByRole('radiogroup', {name: 'Unit system'});
    await expect(unitGroup).toBeVisible();

    const conv = unitGroup.getByRole('radio', {name: 'Conventional'});
    const si = unitGroup.getByRole('radio', {name: 'SI'});
    await expect(conv).toHaveAttribute('aria-checked', 'true');
    await expect(si).toHaveAttribute('aria-checked', 'false');

    await conv.focus();
    await page.keyboard.press('ArrowRight');
    await expect(si).toBeFocused();
    await expect(si).toHaveAttribute('aria-checked', 'true');
    await expect(conv).toHaveAttribute('aria-checked', 'false');

    await page.keyboard.press('ArrowLeft');
    await expect(conv).toBeFocused();
    await expect(conv).toHaveAttribute('aria-checked', 'true');
  });
});

test.describe('Card info panels inside the More sheet', () => {
  test.use({viewport: {width: 390, height: 844}});

  test('mobile 390px: Add note and Sources drill in inside the More sheet, preserve scroll, and Edit note opens Your note directly', async ({page}) => {
    await page.goto('/preview/practice');
    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: /Sure/}).click();
    await page.getByRole('button', {name: 'Check answer'}).click();
    await expect(page.locator('.student-reveal__verdict')).toBeVisible();

    // Scroll mid-way into the reveal rationale and record scrollY.
    await page.evaluate(() => window.scrollTo(0, 120));
    const scrollBefore = await page.evaluate(() => window.scrollY);
    expect(scrollBefore).toBe(120);

    // Tap the sticky More button at its on-screen coordinates (avoiding synthetic scrollIntoViewIfNeeded on sticky).
    const moreBtn = page.getByRole('button', {name: 'More options'});
    const moreBox = await moreBtn.boundingBox();
    expect(moreBox).not.toBeNull();
    await page.mouse.click(moreBox!.x + moreBox!.width / 2, moreBox!.y + moreBox!.height / 2);
    const moreDialog = page.getByRole('dialog', {name: 'More options'});
    await expect(moreDialog).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    // 1. Add note transitions the open sheet directly to "Your note" with focused textarea and no page scroll.
    await moreDialog.getByRole('button', {name: 'Add note'}).click();
    const noteDialog = page.getByRole('dialog', {name: 'Your note'});
    await expect(noteDialog).toBeVisible();
    const textarea = noteDialog.getByRole('textbox', {name: 'Personal note'});
    await expect(textarea).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
    // No inline editor mounted inside QuestionView.
    await expect(page.locator('.q2-reveal .mp-note-panel')).toHaveCount(0);

    // Accessibility check on the open Your note sub-view.
    const noteAxe = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    expect(noteAxe.violations).toEqual([]);

    // 2. Back returns to More options inside the same open sheet and restores focus to Add note.
    await noteDialog.getByRole('button', {name: 'Back to More options'}).click();
    await expect(moreDialog).toBeVisible();
    await expect(moreDialog.getByRole('button', {name: 'Add note'})).toBeFocused();

    // 3. Sources transitions to "Sources" sub-view with Back and Close; Back returns; Escape closes and focuses More.
    await moreDialog.getByRole('button', {name: 'Sources'}).click();
    const sourcesDialog = page.getByRole('dialog', {name: 'Sources'});
    await expect(sourcesDialog).toBeVisible();
    await expect(sourcesDialog.getByRole('region', {name: 'Review and sources'})).toBeVisible();
    await expect(page.locator('.q2-reveal .q2-meta-panel')).toHaveCount(0);
    await sourcesDialog.getByRole('button', {name: 'Back to More options'}).click();
    await expect(moreDialog).toBeVisible();
    await expect(moreDialog.getByRole('button', {name: 'Sources'})).toBeFocused();

    // 4. Unsaved text triggers the inline guard on Back and Escape, preserves draft via Keep draft with badges, and guards Next.
    await moreDialog.getByRole('button', {name: 'Add note'}).click();
    await expect(noteDialog).toBeVisible();
    await textarea.fill('Remember: B is the placeholder rule.');

    // Back triggers inline guard; Keep editing stays in the editor and restores focus.
    await noteDialog.getByRole('button', {name: 'Back to More options'}).click();
    await expect(noteDialog.getByText('Unsaved note draft')).toBeVisible();
    await noteDialog.getByRole('button', {name: 'Keep editing'}).click();
    await expect(noteDialog.getByText('Unsaved note draft')).toBeHidden();
    await expect(textarea).toBeFocused();

    // Escape triggers inline guard; Keep draft closes the sheet while preserving the draft and showing badges.
    await page.keyboard.press('Escape');
    await expect(noteDialog).toBeVisible();
    await expect(noteDialog.getByText('Unsaved note draft')).toBeVisible();
    await noteDialog.getByRole('button', {name: 'Keep draft'}).click();
    await expect(noteDialog).toBeHidden();
    await expect(moreBtn.locator('.q2-sticky__more-dot')).toBeVisible();

    // Clicking Next question (or pressing Enter with focus outside buttons) while a draft is unsaved prompts Review draft / Discard & continue.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Enter');
    const nextGuard = page.locator('.q2-sticky__draft-guard');
    await expect(nextGuard).toBeVisible();
    await expect(nextGuard).toContainText('Unsaved note draft for this card');
    const reviewBtnBox = await nextGuard.getByRole('button', {name: 'Review draft'}).boundingBox();
    expect(reviewBtnBox).not.toBeNull();
    await page.mouse.click(reviewBtnBox!.x + reviewBtnBox!.width / 2, reviewBtnBox!.y + reviewBtnBox!.height / 2);
    await expect(noteDialog).toBeVisible();
    await expect(textarea).toHaveValue('Remember: B is the placeholder rule.');

    // Returning via Back -> Keep draft shows the Unsaved badge on the Add note row.
    await noteDialog.getByRole('button', {name: 'Back to More options'}).click();
    await noteDialog.getByRole('button', {name: 'Keep draft'}).click();
    await expect(moreDialog).toBeVisible();
    await expect(moreDialog.getByRole('button', {name: /Add note/}).locator('.q2-more-sheet__badge')).toHaveText('Unsaved');

    // Reopen note, Save & close clears badges, closes sheet, restores focus to More, preserves scroll, and shows inline preview.
    await moreDialog.getByRole('button', {name: /Add note/}).click();
    await expect(textarea).toHaveValue('Remember: B is the placeholder rule.');
    await noteDialog.getByRole('button', {name: 'Save & close'}).click();
    await expect(noteDialog).toBeHidden();
    await expect(moreBtn.locator('.q2-sticky__more-dot')).toHaveCount(0);
    await expect(moreBtn).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);

    const preview = page.locator('.q2-reveal .mp-note-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('Remember: B is the placeholder rule.');

    // 5. Tapping Edit note on inline QuestionNotePreview opens Your note sub-view directly with existing text.
    await preview.getByRole('button', {name: 'Edit note'}).click();
    await expect(noteDialog).toBeVisible();
    await expect(textarea).toHaveValue('Remember: B is the placeholder rule.');
    await expect(textarea).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(noteDialog).toBeHidden();
  });
});

test.describe('Bank Saved and Notes card header mobile stacking', () => {
  for (const viewport of [
    {width: 390, height: 844},
    {width: 320, height: 568},
  ]) {
    for (const tab of [
      {key: 'saved', listName: 'Saved questions'},
      {key: 'notes', listName: 'Personal notes'},
    ] as const) {
      test(`mobile ${viewport.width}x${viewport.height}: /preview/bank ${tab.key} cards stack header with full-width meta, 44px actions, and 0px overflow`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await page.goto(`/preview/bank?tab=${tab.key}`);

        const list = page.getByRole('list', {name: tab.listName});
        await expect(list).toBeVisible();

        const rows = list.locator('.rd-saved-row');
        const rowCount = await rows.count();
        expect(rowCount, `${tab.key} tab should render cards`).toBeGreaterThan(0);

        const metrics = await rows.evaluateAll((nodes) =>
          nodes.map((row) => {
            const head = row.querySelector<HTMLElement>('.rd-saved-row__head')!;
            const meta = row.querySelector<HTMLElement>('.rd-saved-row__meta')!;
            const actions = row.querySelector<HTMLElement>('.rd-saved-row__actions')!;
            const updated = actions.querySelector<HTMLElement>('.rd-note-row__updated');
            const editBtn = actions.querySelector<HTMLElement>('.rd-saved-note-toggle');
            const buttons = Array.from(
              actions.querySelectorAll<HTMLElement>('.rd-saved-note-toggle, .rd-saved-row__unsave'),
            ).map((btn) => {
              const r = btn.getBoundingClientRect();
              return {text: (btn.textContent ?? '').trim(), height: r.height, right: r.right};
            });
            const headRect = head.getBoundingClientRect();
            const metaRect = meta.getBoundingClientRect();
            const actionsRect = actions.getBoundingClientRect();
            return {
              headWidth: headRect.width,
              metaWidth: metaRect.width,
              metaHeight: metaRect.height,
              metaBottom: metaRect.bottom,
              actionsTop: actionsRect.top,
              actionsLeft: actionsRect.left,
              actionsRight: actionsRect.right,
              actionsWidth: actionsRect.width,
              updatedLeft: updated ? updated.getBoundingClientRect().left : null,
              updatedTop: updated ? updated.getBoundingClientRect().top : null,
              editRight: editBtn ? editBtn.getBoundingClientRect().right : null,
              editTop: editBtn ? editBtn.getBoundingClientRect().top : null,
              buttons,
            };
          }),
        );

        for (const [index, m] of metrics.entries()) {
          expect(
            Math.abs(m.metaWidth - m.headWidth),
            `${tab.key} row #${index} meta should span full header width (${m.metaWidth} vs ${m.headWidth})`,
          ).toBeLessThanOrEqual(1);
          expect(
            m.metaHeight,
            `${tab.key} row #${index} meta height should stay compact (not inflated by column flex-basis)`,
          ).toBeLessThan(120);
          expect(
            m.actionsTop,
            `${tab.key} row #${index} actions (${m.actionsTop}) should stack below meta (${m.metaBottom})`,
          ).toBeGreaterThanOrEqual(m.metaBottom - 1);
          expect(
            Math.abs(m.actionsWidth - m.headWidth),
            `${tab.key} row #${index} actions should span full header width`,
          ).toBeLessThanOrEqual(1);

          expect(m.buttons.length, `${tab.key} row #${index} should render action buttons`).toBeGreaterThan(0);
          for (const btn of m.buttons) {
            expect(
              btn.height,
              `${tab.key} row #${index} button "${btn.text}" height >= 44px`,
            ).toBeGreaterThanOrEqual(44);
          }

          if (tab.key === 'notes' && m.updatedLeft !== null && m.editRight !== null) {
            expect(
              Math.abs(m.updatedLeft - m.actionsLeft),
              `notes row #${index} timestamp should align left`,
            ).toBeLessThanOrEqual(1);
            if (m.updatedTop !== null && m.editTop !== null && Math.abs(m.updatedTop - m.editTop) < 20) {
              expect(
                Math.abs(m.editRight - m.actionsRight),
                `notes row #${index} Edit note should align right`,
              ).toBeLessThanOrEqual(1);
            }
          }
        }

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(
          overflow,
          `/preview/bank?tab=${tab.key} at ${viewport.width}px should have 0px horizontal overflow`,
        ).toBeLessThanOrEqual(0);
      });
    }
  }
});

test.describe('FocusHeader narrow-viewport two-row grid layout', () => {
  for (const width of [360, 479]) {
    for (const scenario of [
      {label: 'continuous bar (>25Q)', path: '/preview/practice?size=30', trackSelector: '.q2-header__bar'},
      {label: 'segmented track (<=25Q)', path: '/preview/practice', trackSelector: '.q2-header__segments'},
    ]) {
      test(`${width}px ${scenario.label} renders two-row grid with wide progress track, explicit .q2-nav, and zero overflow`, async ({
        page,
      }) => {
        await page.setViewportSize({width, height: 780});
        await page.goto(scenario.path);

        const header = page.locator('.q2-header');
        await expect(header).toBeVisible();
        await expect(header).toHaveClass(/\bq2-header--two-row\b/);

        const metrics = await page.evaluate((trackSelector) => {
          const headerEl = document.querySelector('.q2-header')!;
          const closeEl = headerEl.querySelector(':scope > .q2-header__close')!;
          const actionsEl = headerEl.querySelector(':scope > .q2-header__actions')!;
          const trackEl = headerEl.querySelector(`:scope > ${trackSelector}`)!;
          const navEl = headerEl.querySelector(':scope > .q2-nav')!;
          const timerEl = headerEl.querySelector(':scope > .q2-header__timer')!;
          const triggerEl = navEl.querySelector('.q2-header__count-trigger')!;

          const rect = (el: Element) => {
            const r = el.getBoundingClientRect();
            return {left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height};
          };
          const intersects = (
            a: {left: number; right: number; top: number; bottom: number},
            b: {left: number; right: number; top: number; bottom: number},
          ) =>
            Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
            Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

          const close = rect(closeEl);
          const actions = rect(actionsEl);
          const track = rect(trackEl);
          const nav = rect(navEl);
          const timer = rect(timerEl);
          const trigger = rect(triggerEl);

          return {
            display: getComputedStyle(headerEl).display,
            close,
            actions,
            track,
            nav,
            timer,
            trigger,
            overlapCloseActions: intersects(close, actions),
            overlapTrackNav: intersects(track, nav),
            overlapNavTimer: intersects(nav, timer),
            overlapTrackTimer: intersects(track, timer),
            docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            headerOverflow: headerEl.scrollWidth - headerEl.clientWidth,
          };
        }, scenario.trackSelector);

        expect(metrics.display).toBe('grid');
        expect(metrics.docOverflow).toBeLessThanOrEqual(0);
        expect(metrics.headerOverflow).toBeLessThanOrEqual(0);

        // Row 1: close button on left, actions on right, zero overlap, >= 44px touch targets
        expect(metrics.close.height).toBeGreaterThanOrEqual(44);
        expect(metrics.actions.height).toBeGreaterThanOrEqual(44);
        expect(metrics.close.right).toBeLessThanOrEqual(metrics.actions.left);
        expect(metrics.overlapCloseActions).toBe(0);

        // Row 2: progress track, navigator pill, and timer pill sit below row 1
        expect(metrics.track.top).toBeGreaterThanOrEqual(metrics.close.bottom);
        expect(metrics.nav.top).toBeGreaterThanOrEqual(metrics.close.bottom);
        expect(metrics.timer.top).toBeGreaterThanOrEqual(metrics.actions.bottom);

        // Row 2 horizontal order and spacing: track -> nav -> timer with zero overlap
        expect(metrics.track.width).toBeGreaterThan(100);
        expect(metrics.track.right).toBeLessThanOrEqual(metrics.nav.left);
        expect(metrics.nav.right).toBeLessThanOrEqual(metrics.timer.left);
        expect(metrics.overlapTrackNav).toBe(0);
        expect(metrics.overlapNavTimer).toBe(0);
        expect(metrics.overlapTrackTimer).toBe(0);
        expect(metrics.trigger.height).toBeGreaterThanOrEqual(44);
      });
    }
  }

  test('360px untimed study header stays single-row 56px flex without .q2-header--two-row', async ({page}) => {
    await page.setViewportSize({width: 360, height: 780});
    await page.goto('/preview/study');

    const header = page.locator('.q2-header');
    await expect(header).toBeVisible();
    await expect(header).not.toHaveClass(/\bq2-header--two-row\b/);

    const style = await header.evaluate((el) => ({
      display: getComputedStyle(el).display,
      height: el.getBoundingClientRect().height,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(style.display).toBe('flex');
    expect(Math.round(style.height)).toBe(56);
    expect(style.docOverflow).toBeLessThanOrEqual(0);
  });

  test('480px practice?size=30 header stays single-row 56px flex', async ({page}) => {
    await page.setViewportSize({width: 480, height: 780});
    await page.goto('/preview/practice?size=30');

    const header = page.locator('.q2-header');
    await expect(header).toBeVisible();
    await expect(header).toHaveClass(/\bq2-header--two-row\b/);

    const style = await header.evaluate((el) => ({
      display: getComputedStyle(el).display,
      height: el.getBoundingClientRect().height,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(style.display).toBe('flex');
    expect(Math.round(style.height)).toBe(56);
    expect(style.docOverflow).toBeLessThanOrEqual(0);
  });
});


test.describe('mock score report mobile table fit and scroll-edge fade', () => {
  test('all four MockScoreReport tables fit without horizontal overflow at 390x844', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/preview/mock-result');
    await page.waitForLoadState('networkidle');

    const wraps = page.locator('.msheet-table-wrap');
    await expect(wraps).toHaveCount(4);

    const metrics = await wraps.evaluateAll((els) =>
      els.map((w) => {
        const wrapRect = w.getBoundingClientRect();
        const headers = [...w.querySelectorAll('thead th')].map((th) => {
          const r = th.getBoundingClientRect();
          return {
            text: th.textContent?.trim() ?? '',
            fontSize: parseFloat(getComputedStyle(th).fontSize),
            clippedRight: r.right - wrapRect.right,
          };
        });
        const bodyCells = [...w.querySelectorAll('tbody td')].map((td) => ({
          fontSize: parseFloat(getComputedStyle(td).fontSize),
          textAlign: getComputedStyle(td).textAlign,
        }));
        return {
          label: w.getAttribute('aria-label') ?? '',
          scrollWidth: w.scrollWidth,
          clientWidth: w.clientWidth,
          headers,
          bodyCells,
        };
      }),
    );

    for (const m of metrics) {
      expect(
        m.scrollWidth,
        `${m.label} should not overflow at 390px (${m.scrollWidth} > ${m.clientWidth})`,
      ).toBeLessThanOrEqual(m.clientWidth);

      for (const h of m.headers) {
        expect(h.clippedRight, `header "${h.text}" in ${m.label} must not clip past right edge`).toBeLessThanOrEqual(0.5);
        expect(h.fontSize, `header "${h.text}" font-size >= 11px`).toBeGreaterThanOrEqual(11);
      }
      for (const c of m.bodyCells) {
        expect(c.fontSize, `body cell font-size >= 13px in ${m.label}`).toBeGreaterThanOrEqual(13);
        expect(c.textAlign, `numeric cell stays right-aligned in ${m.label}`).toBe('right');
      }
    }

    await expect(page.locator('section[aria-label="Mock pacing"] td.msheet-pen')).toHaveCount(2);
  });

  test('overflowing table at 320x640 exposes CSS scroll-edge fade and scrolls to end without page overflow', async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    await page.goto('/preview/mock-result');
    await page.waitForLoadState('networkidle');

    const pacingWrap = page.locator('section[aria-label="Mock pacing"] .msheet-table-wrap');
    await expect(pacingWrap).toBeVisible();

    const styleInfo = await pacingWrap.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        bgImage: cs.backgroundImage,
        bgAttachment: cs.backgroundAttachment,
      };
    });

    expect(styleInfo.scrollWidth).toBeGreaterThan(styleInfo.clientWidth);
    expect(styleInfo.bgImage).toContain('linear-gradient');
    expect(styleInfo.bgImage).toContain('radial-gradient');
    expect(styleInfo.bgAttachment).toContain('local');
    expect(styleInfo.bgAttachment).toContain('scroll');

    const scrolledToEnd = await pacingWrap.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
      return el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
    });
    expect(scrolledToEnd).toBe(true);

    const pageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(pageOverflow).toBeLessThanOrEqual(0);
  });

  test('ContrastCardView table inside .msheet-table-wrap stays intact on mobile and desktop', async ({page}) => {
    for (const viewport of [
      {width: 390, height: 844},
      {width: 1280, height: 800},
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/preview/contrast');
      await page.waitForLoadState('networkidle');

      await expect(page.locator('.msheet-table-wrap .mp-contrast-table')).toBeVisible();
      const pageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(pageOverflow, `/preview/contrast at ${viewport.width}px should not overflow page`).toBeLessThanOrEqual(0);
    }
  });
});

test.describe('scorecard typography, blank recheck contrast, and flush ghost buttons', () => {
  for (const width of [360, 390]) {
    test(`/preview/mock-result promotes 40px serif score and aligns flush ghost button at ${width}px`, async ({page}) => {
      await page.setViewportSize({width, height: 844});
      await page.goto('/preview/mock-result');

      const h1 = page.getByRole('heading', {name: 'Where the marks went'});
      await expect(h1).toBeVisible();

      const scoreEl = page.locator('.msheet-score__value.mp-report-score');
      await expect(scoreEl).toBeVisible();
      await expect(scoreEl.locator('small')).toBeVisible();

      const scoreStyle = await scoreEl.evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          fontSize: parseFloat(cs.fontSize),
          fontWeight: Number(cs.fontWeight),
          fontOpticalSizing: cs.fontOpticalSizing,
          fontVariantNumeric: cs.fontVariantNumeric,
        };
      });
      expect(scoreStyle.fontSize).toBe(40);
      expect(scoreStyle.fontWeight).toBeGreaterThanOrEqual(700);
      expect(scoreStyle.fontOpticalSizing).toBe('auto');
      expect(scoreStyle.fontVariantNumeric).toContain('tabular-nums');

      const backBtn = page.getByRole('link', {name: 'Back to Timed mock'});
      const ghostBtn = page.getByRole('link', {name: 'See Mark sheet'});
      await expect(backBtn).toBeVisible();
      await expect(ghostBtn).toBeVisible();

      const alignment = await page.evaluate(() => {
        const heading = document.querySelector('h1.student-h1');
        const back = document.querySelector('.student-actions-row--stack a.ui-btn--secondary');
        const ghost = document.querySelector('.student-actions-row--stack a.ui-btn--ghost');
        if (!heading || !back || !ghost) return null;
        const hRect = heading.getBoundingClientRect();
        const bRect = back.getBoundingClientRect();
        const gRect = ghost.getBoundingClientRect();
        const gStyle = getComputedStyle(ghost);
        const padLeft = parseFloat(gStyle.paddingLeft);
        const borderLeft = parseFloat(gStyle.borderLeftWidth);
        return {
          headingLeft: hRect.left,
          backBottom: bRect.bottom,
          ghostTop: gRect.top,
          ghostHeight: gRect.height,
          ghostTextLeft: gRect.left + padLeft + borderLeft,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(alignment).not.toBeNull();
      expect(alignment!.ghostHeight).toBeGreaterThanOrEqual(44);
      expect(alignment!.ghostTop).toBeGreaterThanOrEqual(alignment!.backBottom - 1);
      expect(Math.abs(alignment!.ghostTextLeft - alignment!.headingLeft)).toBeLessThanOrEqual(1.5);
      expect(alignment!.overflow).toBeLessThanOrEqual(0);
    });
  }

  for (const theme of ['light', 'dark'] as const) {
    test(`/preview/progress blank recheck dash passes color-contrast and numerals use tabular-nums in ${theme} theme`, async ({page}) => {
      await page.setViewportSize({width: 390, height: 844});
      await page.goto('/preview/progress');
      await page.evaluate((nextTheme) => {
        document.documentElement.setAttribute('data-theme', nextTheme);
      }, theme);

      const blankDash = page.locator('.msheet-score__value--blank').first();
      await expect(blankDash).toBeVisible();

      const valueStyle = await blankDash.evaluate((el) => {
        const cs = getComputedStyle(el);
        return {
          fontOpticalSizing: cs.fontOpticalSizing,
          fontVariantNumeric: cs.fontVariantNumeric,
        };
      });
      expect(valueStyle.fontOpticalSizing).toBe('auto');
      expect(valueStyle.fontVariantNumeric).toContain('tabular-nums');

      const costNum = page.locator('.ms2-cost__num').first();
      if ((await costNum.count()) > 0) {
        const costTabular = await costNum.evaluate((el) => getComputedStyle(el).fontVariantNumeric);
        expect(costTabular).toContain('tabular-nums');
      }

      const axeReport = await new AxeBuilder({page})
        .include('.ms2-scores')
        .withRules(['color-contrast'])
        .analyze();
      expect(axeReport.violations).toEqual([]);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }
});


test.describe('mobile 44px touch targets and 14px typography floors', () => {
  for (const viewport of [
    {width: 360, height: 800},
    {width: 390, height: 844},
  ]) {
    test(`mobile ${viewport.width}x${viewport.height}: disclosures, links, header trigger, and progress track meet 44x44px and 14px floors`, async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'mobile', 'Mobile 44px/14px floor contract runs on the mobile project');
      await page.setViewportSize(viewport);

      async function expectControlFloors(selector: string, routeLabel: string) {
        const loc = page.locator(selector);
        // Some panels load on demand, so wait for the first match before counting.
        await loc.first().waitFor({state: 'attached'});
        const count = await loc.count();
        expect(count, `${routeLabel} should render ${selector}`).toBeGreaterThan(0);
        let visibleCount = 0;
        for (let i = 0; i < count; i += 1) {
          const el = loc.nth(i);
          if (!(await el.isVisible())) continue;
          visibleCount += 1;
          const box = await el.boundingBox();
          expect(box, `${routeLabel} ${selector} #${i} should have a bounding box`).not.toBeNull();
          expect(box!.width, `${routeLabel} ${selector} #${i} width >= 44px`).toBeGreaterThanOrEqual(44);
          expect(box!.height, `${routeLabel} ${selector} #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
          const fontSize = await el.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
          expect(fontSize, `${routeLabel} ${selector} #${i} font-size >= 14px`).toBeGreaterThanOrEqual(14);
        }
        expect(visibleCount, `${routeLabel} should have at least one visible ${selector}`).toBeGreaterThan(0);
      }

      async function expectZeroOverflow(routeLabel: string) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${routeLabel} at ${viewport.width}px should have zero horizontal overflow`).toBeLessThanOrEqual(0);
      }

      // /preview/today & /kit: .chart-table summary >= 44x44px and >= 14px
      await page.goto('/preview/today');
      await expectControlFloors('.chart-table summary', '/preview/today');
      await expectZeroOverflow('/preview/today');

      await page.goto('/kit');
      await expectControlFloors('.chart-table summary', '/kit');

      // /preview/mock-result: .mp-changes-card__link >= 44x44px and >= 14px
      await page.goto('/preview/mock-result');
      await expectControlFloors('.mp-changes-card__link', '/preview/mock-result');
      await expectZeroOverflow('/preview/mock-result');

      // /preview/progress (Trends tab): .ms2-trend__table summary and .ms2-trend__table-link >= 44x44px and >= 14px
      await page.goto('/preview/progress');
      await page.getByRole('tab', {name: 'Trends'}).click();
      await expectControlFloors('.ms2-trend__table summary', '/preview/progress');
      const trendSummaries = page.locator('.ms2-trend__table summary');
      const trendSummaryCount = await trendSummaries.count();
      for (let i = 0; i < trendSummaryCount; i += 1) {
        await trendSummaries.nth(i).click();
      }
      await expectControlFloors('.ms2-trend__table-link', '/preview/progress');
      await expectZeroOverflow('/preview/progress');

      // /preview/practice & /preview/recheck: .trust-strip__summary, .q2-header__count-trigger,
      // zero sub-44px .q2-header__seg-btn buttons, and navigator Sheet with >= 44x44px tiles.
      for (const route of ['/preview/practice', '/preview/recheck']) {
        await page.goto(route);
        await expectControlFloors('.trust-strip__summary', route);
        await expectControlFloors('.q2-header__count-trigger', route);

        const segBtnWidths = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('.q2-header__seg-btn')).map(
            (el) => el.getBoundingClientRect().width,
          ),
        );
        const sub44SegBtns = segBtnWidths.filter((w) => w < 44);
        expect(sub44SegBtns, `${route} should render zero .q2-header__seg-btn buttons narrower than 44px on mobile`).toEqual([]);

        const progressTrack = page.locator('.q2-header__segments');
        await expect(progressTrack).toHaveAttribute('role', 'progressbar');

        // Tap .q2-header__count-trigger to open the question navigator sheet and verify 44x44px tiles
        await page.locator('.q2-header__count-trigger').click();
        const sheet = page.locator('.q2-nav-sheet');
        await expect(sheet).toBeVisible();
        const paletteTiles = sheet.locator('.mp-palette__cell');
        await paletteTiles.first().waitFor({state: 'visible'});
        const tileCount = await paletteTiles.count();
        expect(tileCount, `${route} navigator sheet should render palette tiles`).toBeGreaterThan(0);
        for (let i = 0; i < Math.min(tileCount, 10); i += 1) {
          const tile = paletteTiles.nth(i);
          const box = await tile.boundingBox();
          expect(box, `${route} navigator tile #${i} should have a bounding box`).not.toBeNull();
          expect(box!.width, `${route} navigator tile #${i} width >= 44px`).toBeGreaterThanOrEqual(44);
          expect(box!.height, `${route} navigator tile #${i} height >= 44px`).toBeGreaterThanOrEqual(44);
        }
        await page.keyboard.press('Escape');
        await expect(sheet).toBeHidden();
        await expectZeroOverflow(route);
      }
    });
  }
});
