import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const STORAGE_KEY = 'recall.shortcuts.v1';

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((t) => {
    document.documentElement.setAttribute('data-theme', t);
  }, theme);
}

// The tools fade in, so contrast is only meaningful once entry animations end.
async function animationsDone(page: Page) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))),
  );
}

test.describe('ExamTools keyboard and WCAG 2.2 accessibility contract', () => {
  test('BasicCalculator and LabReferencePanel pass axe-core in light and dark themes', async ({page}) => {
    await page.goto('/preview/practice');

    const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
    const calcTrigger = page.getByRole('button', {name: 'Calc', exact: true});
    await expect(labsTrigger).toBeVisible();
    await expect(calcTrigger).toBeVisible();

    for (const theme of ['light', 'dark'] as const) {
      await setTheme(page, theme);

      // Open BasicCalculator and run axe-core.
      await calcTrigger.click();
      const calcBody = page.locator('.et-calc-body');
      await expect(calcBody).toBeVisible();

      await animationsDone(page);
      const calcReport = await new AxeBuilder({page}).analyze();
      expect(
        calcReport.violations.map((v) => `${v.id}: ${v.nodes.length}`),
        `Calculator axe violations in ${theme} theme`,
      ).toEqual([]);

      await page.keyboard.press('Escape');
      await expect(calcBody).not.toBeVisible();

      // Open LabReferencePanel and run axe-core.
      await labsTrigger.click();
      const labList = page.locator('.et-lab-list');
      await expect(labList).toBeVisible();

      await animationsDone(page);
      const labsReport = await new AxeBuilder({page}).analyze();
      expect(
        labsReport.violations.map((v) => `${v.id}: ${v.nodes.length}`),
        `LabReferencePanel axe violations in ${theme} theme`,
      ).toEqual([]);

      await page.keyboard.press('Escape');
      await expect(labList).not.toBeVisible();
    }
  });

  test('disabling Keyboard shortcuts in Settings disables Shift+L and Shift+C, omits aria-keyshortcuts, and keeps Escape active', async ({page}) => {
    await page.goto('/preview/settings');
    const toggle = page.getByRole('switch', {name: 'Keyboard shortcuts'});
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(await page.evaluate((k) => window.localStorage.getItem(k), STORAGE_KEY)).toBe('false');

    await page.goto('/preview/practice', {waitUntil: 'networkidle'});
    const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
    const calcTrigger = page.getByRole('button', {name: 'Calc', exact: true});
    const labsBody = page.locator('.et-labs-body');
    const calcBody = page.locator('.et-calc-body');

    await expect(labsTrigger).not.toHaveAttribute('aria-keyshortcuts');
    await expect(calcTrigger).not.toHaveAttribute('aria-keyshortcuts');

    // Pressing Shift+L and Shift+C must not open either panel when shortcuts are disabled.
    await page.keyboard.press('Shift+L');
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'false');
    await expect(labsBody).not.toBeVisible();

    await page.keyboard.press('Shift+C');
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'false');
    await expect(calcBody).not.toBeVisible();

    // Opening via click works, and Escape still closes the open panel.
    await labsTrigger.click();
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'true');
    await expect(labsBody).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'false');
    await expect(labsBody).not.toBeVisible();

    await calcTrigger.click();
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'true');
    await expect(calcBody).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'false');
    await expect(calcBody).not.toBeVisible();

    // Re-enable shortcuts and verify aria-keyshortcuts and Shift+L / Shift+C work again.
    await page.goto('/preview/settings');
    await page.getByRole('switch', {name: 'Keyboard shortcuts'}).click();
    await expect(page.getByRole('switch', {name: 'Keyboard shortcuts'})).toHaveAttribute('aria-checked', 'true');

    await page.goto('/preview/practice', {waitUntil: 'networkidle'});
    await expect(page.getByRole('button', {name: 'Labs', exact: true})).toHaveAttribute('aria-keyshortcuts', 'Shift+L');
    await expect(page.getByRole('button', {name: 'Calc', exact: true})).toHaveAttribute('aria-keyshortcuts', 'Shift+C');

    await page.keyboard.press('Shift+C');
    await expect(page.locator('.et-calc-body')).toBeVisible();
    await page.keyboard.press('Shift+C');
    await expect(page.locator('.et-calc-body')).not.toBeVisible();

    await page.keyboard.press('Shift+L');
    await expect(page.locator('.et-labs-body')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.et-labs-body')).not.toBeVisible();
  });

  test('BasicCalculator activates focused keypad buttons on Enter while keeping container Enter and = evaluation', async ({page}) => {
    await page.goto('/preview/practice');
    await page.getByRole('button', {name: 'Calc'}).click();

    const calcBody = page.locator('.et-calc-body');
    const displayValue = calcBody.locator('.et-calc-value');
    const memBadge = calcBody.locator('.et-calc-mem-badge');
    await expect(calcBody).toBeVisible();

    // Enter 9 via keyboard while container has focus.
    await calcBody.focus();
    await page.keyboard.press('9');
    await expect(displayValue).toHaveText('9');

    // Focus M+ and press Enter -> stores 9 in memory.
    const mPlus = calcBody.getByRole('button', {name: 'M+, Memory add'});
    await mPlus.focus();
    await page.keyboard.press('Enter');
    await expect(memBadge).toBeVisible();
    await expect(displayValue).toHaveText('9');

    // Focus AC and press Enter -> clears display to 0 (keeps memory).
    const ac = calcBody.getByRole('button', {name: 'AC, All clear'});
    await ac.focus();
    await page.keyboard.press('Enter');
    await expect(displayValue).toHaveText('0');

    // Focus MR and press Enter -> recalls 9 from memory.
    const mr = calcBody.getByRole('button', {name: 'MR, Memory recall'});
    await mr.focus();
    await page.keyboard.press('Enter');
    await expect(displayValue).toHaveText('9');

    // Focus √ and press Enter -> square root of 9 = 3.
    const sqrt = calcBody.getByRole('button', {name: 'Square root'});
    await sqrt.focus();
    await page.keyboard.press('Enter');
    await expect(displayValue).toHaveText('3');

    // Focus ± and press Enter -> toggles sign to -3.
    const toggleSign = calcBody.getByRole('button', {name: 'Toggle sign'});
    await toggleSign.focus();
    await page.keyboard.press('Enter');
    await expect(displayValue).toHaveText('-3');

    // Focus M− and press Enter -> 9 - (-3) = 12 in memory; MR confirms 12.
    const mMinus = calcBody.getByRole('button', {name: 'M−, Memory subtract'});
    await mMinus.focus();
    await page.keyboard.press('Enter');
    await mr.focus();
    await page.keyboard.press('Enter');
    await expect(displayValue).toHaveText('12');

    // Focus MC and press Enter -> clears memory badge.
    const mc = calcBody.getByRole('button', {name: 'MC, Memory clear'});
    await mc.focus();
    await page.keyboard.press('Enter');
    await expect(memBadge).toHaveCount(0);

    // Container-level Enter still evaluates equals.
    await ac.focus();
    await page.keyboard.press('Enter');
    await calcBody.focus();
    await page.keyboard.press('5');
    await page.keyboard.press('+');
    await page.keyboard.press('7');
    await page.keyboard.press('Enter');
    await expect(displayValue).toHaveText('12');

    // '=' evaluates equals even when focus is on a keypad button.
    await page.keyboard.press('+');
    await page.keyboard.press('3');
    await sqrt.focus();
    await page.keyboard.press('=');
    await expect(displayValue).toHaveText('15');
  });

  test('LabReferencePanel supports keyboard scrolling and debounced polite search announcements', async ({page}) => {
    await page.goto('/preview/practice');

    const polite = page.locator('[data-live-region="polite"]');
    await expect(polite).toHaveText('');

    await page.getByRole('button', {name: 'Labs'}).click();
    const searchInput = page.locator('[data-exam-tool="labs-search"]');
    const labList = page.locator('.et-lab-list');
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toBeFocused();

    // Initial open must not emit a polite announcement.
    await page.waitForTimeout(350);
    await expect(polite).toHaveText('');

    // Typing a matching query announces count after 300ms debounce without moving focus.
    await searchInput.fill('HCO3');
    await expect(searchInput).toBeFocused();
    await expect(polite).toHaveText('1 lab value matches “HCO3”.');
    await expect(searchInput).toBeFocused();

    // Typing a non-matching query announces empty state without moving focus.
    await searchInput.fill('zzz-no-lab-match');
    await expect(polite).toHaveText('No lab values match “zzz-no-lab-match”.');
    await expect(searchInput).toBeFocused();

    // Clearing the query announces the full count.
    await searchInput.fill('');
    await expect(polite).toHaveText(/Showing all \d+ lab values\./);

    // Tabbing from search input reaches .et-lab-list (search -> unit radio group -> .et-lab-list).
    await searchInput.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(labList).toBeFocused();
    await expect(labList).toHaveAttribute('tabindex', '0');

    // Verify .et-lab-list overflows and scrolls with keyboard keys.
    const beforeScroll = await labList.evaluate((el) => ({
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    expect(beforeScroll.scrollHeight).toBeGreaterThan(beforeScroll.clientHeight);
    expect(beforeScroll.scrollTop).toBe(0);

    await page.keyboard.press('PageDown');
    await expect
      .poll(() => labList.evaluate((el) => el.scrollTop))
      .toBeGreaterThan(0);
  });

  test('ExamToolShell renders geometry-matched loading skeletons and keeps the same container mounted when chunks resolve', async ({page}, info) => {
    const isMobile = info.project.name === 'mobile';
    let releaseLabs!: () => void;
    let releaseCalc!: () => void;
    const labsHold = new Promise<void>((resolve) => {
      releaseLabs = resolve;
    });
    const calcHold = new Promise<void>((resolve) => {
      releaseCalc = resolve;
    });

    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes('Search lab values')) {
        await labsHold;
      } else if (body.includes('Calculator keypad')) {
        await calcHold;
      }
      await route.fulfill({response, body});
    });

    await page.goto('/preview/practice');
    const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
    const calcTrigger = page.getByRole('button', {name: 'Calc', exact: true});

    // Open Labs while chunk is pending: shell + skeleton appear immediately.
    await labsTrigger.click();
    const labsShell = isMobile
      ? page.locator('dialog.et-sheet[data-exam-tool="labs"]')
      : page.locator('aside.et-drawer[data-exam-tool="labs"]');
    await expect(labsShell).toBeVisible();
    const labsSkeleton = labsShell.locator('[role="status"][aria-label="Loading lab values"]');
    await expect(labsSkeleton).toBeVisible();
    await expect(labsSkeleton.locator('.ui-skeleton').first()).toBeVisible();

    // Tag the mounted shell node so we can verify it is not unmounted/re-opened on resolve.
    await labsShell.evaluate((el) => {
      el.setAttribute('data-shell-instance', 'labs-1');
    });

    releaseLabs();
    await expect(labsShell.locator('[data-exam-tool="labs-search"]')).toBeVisible();
    await expect(labsSkeleton).toHaveCount(0);
    await expect(labsShell).toHaveAttribute('data-shell-instance', 'labs-1');

    await page.keyboard.press('Escape');
    await expect(labsShell).not.toBeVisible();
    await expect(labsTrigger).toBeFocused();

    // Open Calc while chunk is pending: shell + skeleton appear immediately.
    await calcTrigger.click();
    const calcShell = isMobile
      ? page.locator('dialog.et-sheet--calc[data-exam-tool="calculator"]')
      : page.locator('aside.et-drawer[data-exam-tool="calculator"]');
    await expect(calcShell).toBeVisible();
    const calcSkeleton = calcShell.locator('[role="status"][aria-label="Loading calculator"]');
    await expect(calcSkeleton).toBeVisible();
    await expect(calcSkeleton.locator('.ui-skeleton').first()).toBeVisible();

    await calcShell.evaluate((el) => {
      el.setAttribute('data-shell-instance', 'calc-1');
    });

    releaseCalc();
    await expect(calcShell.locator('.et-calc-grid [aria-label="Equals"]')).toBeVisible();
    await expect(calcSkeleton).toHaveCount(0);
    await expect(calcShell).toHaveAttribute('data-shell-instance', 'calc-1');

    await page.keyboard.press('Escape');
    await expect(calcShell).not.toBeVisible();
    await expect(calcTrigger).toBeFocused();
  });

  test('chunk load errors on mobile render inside Sheet with Try again focus, backdrop/Escape dismissal, and auto-retry on reopen', async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});

    let failLabs = true;
    await page.route('**/_next/static/chunks/*.js', async (route) => {
      const response = await route.fetch();
      const body = await response.text();
      if (body.includes('Search lab values') && failLabs) {
        await route.abort('failed');
        return;
      }
      await route.fulfill({response, body});
    });

    await page.goto('/preview/practice');
    const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
    await labsTrigger.click();

    const sheet = page.locator('dialog.et-sheet[data-exam-tool="labs"]');
    await expect(sheet).toBeVisible();
    const alert = sheet.getByRole('alert');
    await expect(alert).toBeVisible();
    const retryButton = alert.getByRole('button', {name: 'Try again'});
    await expect(retryButton).toBeVisible();
    await expect(retryButton).toBeFocused();

    // Verify modal focus trap is active (native dialog.showModal() sets open + :modal).
    const isModal = await sheet.evaluate((el) => el.matches(':modal'));
    expect(isModal).toBe(true);

    // Dismiss via backdrop click (top-left corner above the bottom sheet).
    await page.mouse.click(10, 10);
    await expect(sheet).not.toBeVisible();
    await expect(labsTrigger).toBeFocused();

    // Open again while still failing and dismiss via Escape.
    await labsTrigger.click();
    await expect(retryButton).toBeVisible();
    await expect(retryButton).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(sheet).not.toBeVisible();
    await expect(labsTrigger).toBeFocused();

    // Restore network and reopen: must load LabReferencePanel directly without clicking Try again.
    failLabs = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await labsTrigger.click();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('[data-exam-tool="labs-search"]')).toBeVisible();
    await expect(sheet.getByRole('button', {name: 'Try again'})).toHaveCount(0);
  });

  test('desktop right drawer switches between Lab values and Calculator in place while preserving state and switches to Sheet below 960px', async ({page}, info) => {
    test.skip(info.project.name === 'mobile', 'Desktop drawer switcher test');
    await page.setViewportSize({width: 1280, height: 800});
    await page.goto('/preview/practice');

    const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
    const calcTrigger = page.getByRole('button', {name: 'Calc', exact: true});

    // Open Calculator in the right-docked drawer and enter a value + store memory.
    await calcTrigger.click();
    const drawer = page.locator('aside.et-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAttribute('data-exam-tool', 'calculator');
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'true');
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'false');

    const calcTab = drawer.getByRole('tab', {name: 'Calculator', exact: true});
    const labsTab = drawer.getByRole('tab', {name: 'Lab values', exact: true});
    await expect(calcTab).toHaveAttribute('aria-selected', 'true');
    await expect(labsTab).toHaveAttribute('aria-selected', 'false');

    const calcBody = drawer.locator('.et-calc-body');
    await calcBody.focus();
    await page.keyboard.press('4');
    await page.keyboard.press('2');
    await calcBody.getByRole('button', {name: 'M+, Memory add'}).click();
    await expect(calcBody.locator('.et-calc-value')).toHaveText('42');
    await expect(calcBody.locator('.et-calc-mem-badge')).toBeVisible();

    // Switch to Lab values via the drawer segmented tab switcher.
    await labsTab.click();
    await expect(drawer).toHaveAttribute('data-exam-tool', 'labs');
    await expect(labsTab).toHaveAttribute('aria-selected', 'true');
    await expect(calcTab).toHaveAttribute('aria-selected', 'false');
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'true');
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('aside.et-drawer')).toHaveCount(1);

    const searchInput = drawer.locator('[data-exam-tool="labs-search"]');
    await searchInput.fill('HCO3');
    await drawer.getByRole('radio', {name: 'SI', exact: true}).click();
    await expect(drawer.getByRole('radio', {name: 'SI', exact: true})).toHaveAttribute('aria-checked', 'true');

    // Switch back to Calculator via the top-bar Calc trigger and verify display + memory persisted.
    await calcTrigger.click();
    await expect(drawer).toHaveAttribute('data-exam-tool', 'calculator');
    await expect(drawer.locator('.et-calc-value')).toHaveText('42');
    await expect(drawer.locator('.et-calc-mem-badge')).toBeVisible();

    // Switch back to Lab values via top-bar Labs trigger and verify search + unit system persisted.
    await labsTrigger.click();
    await expect(drawer).toHaveAttribute('data-exam-tool', 'labs');
    await expect(drawer.locator('[data-exam-tool="labs-search"]')).toHaveValue('HCO3');
    await expect(drawer.getByRole('radio', {name: 'SI', exact: true})).toHaveAttribute('aria-checked', 'true');

    // Switch back to Calculator via drawer tab, press Escape -> closes drawer & restores focus to Calc button.
    await calcTab.click();
    await expect(drawer.locator('.et-calc-value')).toHaveText('42');
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(calcTrigger).toBeFocused();
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'false');

    // Reopen Calculator and resize below 960px -> switches cleanly to mobile Sheet with state preserved.
    await calcTrigger.click();
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.et-calc-value')).toHaveText('42');
    await page.setViewportSize({width: 760, height: 800});
    const mobileSheet = page.locator('dialog.et-sheet--calc[data-exam-tool="calculator"]');
    await expect(mobileSheet).toBeVisible();
    await expect(page.locator('aside.et-drawer')).toHaveCount(0);
    await expect(mobileSheet.locator('.et-calc-value')).toHaveText('42');
    await expect(mobileSheet.locator('.et-calc-mem-badge')).toBeVisible();
  });
});
