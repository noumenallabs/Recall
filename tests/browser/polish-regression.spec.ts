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

test.describe('plain-language skip/pause labels and inline undo banner', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('practice: Skip today and Pause card show inline undo banner, restore on Undo, and auto-clear on submit or dismiss', async ({page}) => {
    await page.goto('/preview/practice');

    await expect(page.getByRole('button', {name: /Skip today/})).toBeVisible();
    await expect(page.getByRole('button', {name: /Pause card/})).toBeVisible();
    await expect(page.getByRole('button', {name: /^Bury$/})).toHaveCount(0);
    await expect(page.getByRole('button', {name: /^Suspend$/})).toHaveCount(0);

    // 1. Skip today advances to Question 2 and shows inline banner with Undo.
    await expect(page.getByText('Fixture question 1:')).toBeVisible();
    await page.getByRole('button', {name: /Skip today/}).click();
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
    await page.getByRole('button', {name: /Skip today/}).click();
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

    await expect(page.getByRole('button', {name: /Skip today/})).toBeVisible();
    await expect(page.getByRole('button', {name: /Pause card/})).toBeVisible();

    // Skip today from read mode advances to next study card with inline banner.
    await page.getByRole('button', {name: /Skip today/}).click();
    await expect(page.getByRole('heading', {name: 'Fixture concept B'})).toBeVisible();
    const banner = page.locator('.q2-action-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Skipped until tomorrow.');

    // Undo restores the first study card.
    await banner.getByRole('button', {name: 'Undo'}).click();
    await expect(page.getByRole('heading', {name: 'Fixture concept B'})).toHaveCount(0);
    await expect(banner).toContainText('Card restored.');

    // Pause card advances and includes Paused cards link.
    await page.getByRole('button', {name: /Pause card/}).click();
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
