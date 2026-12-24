import {test, expect} from '@playwright/test';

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

  test('desktop 1280px renders accurate kbd badges across read, pre-reveal, and post-reveal states', async ({page}) => {
    await page.setViewportSize({width: 1280, height: 800});
    await page.goto('/preview/study');

    // Study read phase: Space on primary, B on Bury, Shift+S on Suspend inside More sheet.
    await expect(page.locator('.q2-sticky__btn .mp-kbd--btn')).toHaveText('Space');
    await page.getByRole('button', {name: 'More options'}).click();
    let dialog = page.getByRole('dialog', {name: 'More options'});
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Bury'}).locator('.mp-kbd')).toHaveText('B');
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Suspend'}).locator('.mp-kbd')).toHaveText('Shift+S');
    await page.keyboard.press('Escape');

    // Study test (pre-reveal) phase: Enter on primary, Shift+B on Bury, Shift+S on Suspend.
    await page.getByRole('button', {name: /Test me/}).click();
    await expect(page.locator('.q2-sticky__btn .mp-kbd--btn')).toHaveText('Enter');
    await page.getByRole('button', {name: 'More options'}).click();
    dialog = page.getByRole('dialog', {name: 'More options'});
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Bury'}).locator('.mp-kbd')).toHaveText('Shift+B');
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Suspend'}).locator('.mp-kbd')).toHaveText('Shift+S');
    await page.keyboard.press('Escape');

    // Study post-reveal phase: Z on Undo, Enter on primary, B on Bury, Shift+S on Suspend.
    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: /Sure/}).click();
    await page.getByRole('button', {name: 'Check answer'}).click();

    await expect(page.locator('.q2-sticky__link', {hasText: 'Undo'}).locator('.mp-kbd')).toHaveText('Z');
    await expect(page.locator('.q2-sticky__btn .mp-kbd--btn')).toHaveText('Enter');
    await page.getByRole('button', {name: 'More options'}).click();
    dialog = page.getByRole('dialog', {name: 'More options'});
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Bury'}).locator('.mp-kbd')).toHaveText('B');
    await expect(dialog.locator('.q2-more-sheet__row', {hasText: 'Suspend'}).locator('.mp-kbd')).toHaveText('Shift+S');
  });

  test('dark mode renders var(--surface) (#171A21) on .student-sticky', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto('/preview/study');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    const bg = await page.locator('.student-sticky').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(23, 26, 33)');
  });
});
