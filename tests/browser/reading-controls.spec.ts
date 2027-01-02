import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('Settings theme and text size controls persist across reload without FOUC and pass axe', async ({page}) => {
  await page.goto('/preview/settings');

  const themeGroup = page.getByRole('radiogroup', {name: 'Theme'});
  const sizeGroup = page.getByRole('radiogroup', {name: 'Text size'});
  await expect(themeGroup).toBeVisible();
  await expect(sizeGroup).toBeVisible();

  await expect(themeGroup.getByRole('radio', {name: 'System'})).toHaveAttribute('aria-checked', 'true');
  await expect(sizeGroup.getByRole('radio', {name: 'M'})).toHaveAttribute('aria-checked', 'true');

  // Switch to Dark theme and L text size.
  await themeGroup.getByRole('radio', {name: 'Dark'}).click();
  await sizeGroup.getByRole('radio', {name: 'L'}).click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'l');

  const storage = await page.evaluate(() => ({
    theme: window.localStorage.getItem('recall.theme'),
    textSize: window.localStorage.getItem('recall.textSize'),
    cookie: document.cookie,
  }));
  expect(storage.theme).toBe('dark');
  expect(storage.textSize).toBe('l');
  expect(storage.cookie).toContain('recall_theme=dark');
  expect(storage.cookie).toContain('recall_text_size=l');

  // Verify SSR HTML already includes data-theme and data-text-size (no FOUC).
  const ssrHtml = await page.request.get('/preview/practice').then((r) => r.text());
  expect(ssrHtml).toMatch(/<html[^>]*data-theme="dark"/);
  expect(ssrHtml).toMatch(/<html[^>]*data-text-size="l"/);

  // Verify accessibility in Dark theme on Settings.
  const report = await new AxeBuilder({page}).analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);

  // Reload and verify persistence.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 'l');
  await expect(page.getByRole('radiogroup', {name: 'Theme'}).getByRole('radio', {name: 'Dark'})).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('radiogroup', {name: 'Text size'}).getByRole('radio', {name: 'L'})).toHaveAttribute('aria-checked', 'true');

  // Switching back to System removes data-theme so OS prefers-color-scheme applies.
  await page.getByRole('radiogroup', {name: 'Theme'}).getByRole('radio', {name: 'System'}).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
});

test('Practice header reading controls scale .q2-stem across S/M/L, pause shortcuts while open, and dismiss on Escape', async ({page}) => {
  await page.goto('/preview/practice');

  const trigger = page.getByRole('button', {name: 'Reading controls', exact: true});
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  // Trigger meets 44x44 touch target minimum.
  const triggerBox = await trigger.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(triggerBox!.width).toBeGreaterThanOrEqual(44);
  expect(triggerBox!.height).toBeGreaterThanOrEqual(44);

  const stem = page.locator('.q2-stem');
  await expect(stem).toBeVisible();
  const stemM = await stem.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

  // Open popover.
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const popover = page.getByRole('dialog', {name: 'Reading controls'});
  await expect(popover).toBeVisible();

  // Single-key answer shortcuts must not fire while the popover is open.
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});
  await page.keyboard.press('1');
  await page.keyboard.press('a');
  await page.keyboard.press('s');
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');
  await expect(popover).toBeVisible();

  // Scale to S and measure computed font size.
  await popover.getByRole('radio', {name: 'S', exact: true}).click();
  const stemS = await stem.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(stemS).toBeLessThan(stemM);
  expect(stemS / stemM).toBeCloseTo(0.9, 1);

  // Scale to L and switch to Dark theme.
  await popover.getByRole('radio', {name: 'L', exact: true}).click();
  await popover.getByRole('radio', {name: 'Dark', exact: true}).click();
  const stemL = await stem.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(stemL).toBeGreaterThan(stemM);
  expect(stemL / stemM).toBeCloseTo(1.15, 1);

  // Verify dark theme token applied to body background.
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(17, 19, 24)');

  // Zero horizontal overflow at L text size.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Accessibility check with popover open in dark mode.
  const report = await new AxeBuilder({page}).analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);

  // Pressing Escape closes the popover, returns focus to trigger, and does not select an option.
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
  await expect(firstOption).toHaveAttribute('aria-checked', 'false');

  // After closing the popover, single-key answer shortcuts work again.
  await page.keyboard.press('1');
  await expect(firstOption).toHaveAttribute('aria-checked', 'true');
});

test('Reading controls popover exposes heading + Close button, restores focus on Close, dismisses on Tab exit without stealing focus, and tolerates Safari pointer focusout', async ({page}) => {
  await page.goto('/preview/practice');

  const trigger = page.getByRole('button', {name: 'Reading controls', exact: true});
  const popover = page.getByRole('dialog', {name: 'Reading controls'});
  const firstOption = page.getByRole('radio', {name: /Fixture option one/});

  // 1. Open popover: heading is linked via aria-labelledby, Close button meets 44x44 touch target, and focus moves inside.
  await trigger.click();
  await expect(popover).toBeVisible();
  const heading = popover.getByRole('heading', {name: 'Reading controls'});
  await expect(heading).toBeVisible();
  const labelledBy = await popover.getAttribute('aria-labelledby');
  expect(labelledBy).toBeTruthy();
  await expect(heading).toHaveAttribute('id', labelledBy!);

  const closeBtn = popover.getByRole('button', {name: 'Close reading controls'});
  await expect(closeBtn).toBeVisible();
  await expect(closeBtn).toBeFocused();
  const closeBox = await closeBtn.boundingBox();
  expect(closeBox).not.toBeNull();
  // Browsers can report a 44px box as 43.999996 after subpixel layout.
  expect(closeBox!.width).toBeGreaterThanOrEqual(43.99);
  expect(closeBox!.height).toBeGreaterThanOrEqual(43.99);

  // 2. Safari pointer-click quirk: pointerdown inside popover followed by focusout with relatedTarget=null keeps popover open.
  await page.evaluate(() => {
    const darkBtn = document.querySelector<HTMLElement>('[data-reading-popover="true"] [role="radio"]');
    const wrap = document.querySelector<HTMLElement>('.q2-reading');
    if (!darkBtn || !wrap) throw new Error('Expected reading controls elements');
    darkBtn.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    wrap.dispatchEvent(new FocusEvent('focusout', {bubbles: true, relatedTarget: null}));
    window.dispatchEvent(new PointerEvent('pointerup', {bubbles: true}));
  });
  await expect(popover).toBeVisible();

  // Clicking Dark and L keeps the popover open.
  await popover.getByRole('radio', {name: 'Dark', exact: true}).click();
  await expect(popover).toBeVisible();
  await popover.getByRole('radio', {name: 'L', exact: true}).click();
  await expect(popover).toBeVisible();

  // 3. Activating Close button closes the popover, restores focus to Aa trigger, and unlocks shortcuts immediately.
  await closeBtn.click();
  await expect(popover).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();

  await page.keyboard.press('Shift+H');
  await expect(page.locator('[data-highlight-mode="true"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-highlight-mode="true"]')).toHaveCount(0);

  // 4. Tabbing past the last control inside the popover closes it immediately without stealing focus back to Aa.
  await trigger.click();
  await expect(popover).toBeVisible();
  await expect(closeBtn).toBeFocused();
  // Close -> Theme radiogroup -> Text size radiogroup -> Timer radiogroup -> next page control outside wrapper.
  await page.keyboard.press('Tab');
  await expect(popover).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(popover).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(popover).toBeVisible();
  await page.keyboard.press('Tab');

  await expect(popover).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).not.toBeFocused();
  const activeOutsideWrap = await page.evaluate(() => {
    const el = document.activeElement;
    return Boolean(el && el !== document.body && !el.closest('.q2-reading'));
  });
  expect(activeOutsideWrap).toBe(true);

  // 5. Session shortcuts work immediately on the next keypress after Tab exit.
  await page.keyboard.press('a');
  await expect(firstOption).toHaveAttribute('aria-checked', 'true');
});

test('.student-stem scales smoothly across S/M/L text sizes', async ({page}) => {
  await page.goto('/preview/practice');
  const sizes = await page.evaluate(() => {
    const el = document.createElement('h2');
    el.className = 'student-stem';
    el.textContent = 'Sample clinical stem';
    document.body.appendChild(el);
    const read = (size: string) => {
      document.documentElement.setAttribute('data-text-size', size);
      return parseFloat(getComputedStyle(el).fontSize);
    };
    const res = {s: read('s'), m: read('m'), l: read('l')};
    el.remove();
    return res;
  });
  expect(sizes.s).toBeLessThan(sizes.m);
  expect(sizes.l).toBeGreaterThan(sizes.m);
  expect(sizes.s / sizes.m).toBeCloseTo(0.9, 1);
  expect(sizes.l / sizes.m).toBeCloseTo(1.15, 1);
});

test('Explanations and personal notes scale proportionally across S/M/L without mobile overflow', async ({page}) => {
  await page.setViewportSize({width: 375, height: 812});
  await page.goto('/preview/practice');

  // Reveal explanation by picking an option, confidence, and checking.
  await page.getByRole('radio', {name: /Fixture option one/}).click();
  await page.getByRole('radio', {name: /Sure/}).click();
  await page.getByRole('button', {name: /Check/i}).click();

  const why = page.locator('.q2-why').first();
  await expect(why).toBeVisible();

  const measure = async (size: 's' | 'm' | 'l', selector: string) => {
    await page.evaluate((nextSize) => {
      document.documentElement.setAttribute('data-text-size', nextSize);
    }, size);
    return page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  };

  const whyS = await measure('s', '.q2-why');
  const whyM = await measure('m', '.q2-why');
  const whyL = await measure('l', '.q2-why');
  expect(whyS / whyM).toBeCloseTo(0.9, 1);
  expect(whyL / whyM).toBeCloseTo(1.15, 1);

  // At L size on mobile width, explanation keeps readable measure and zero horizontal overflow.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Verify post-mock review explanation blocks and personal note editor/preview scale cleanly at mobile width.
  await page.goto('/preview/mock-review');
  const mockWhy = page.locator('.q2-why').first();
  await expect(mockWhy).toBeVisible();
  const mockWhyS = await measure('s', '.q2-why');
  const mockWhyM = await measure('m', '.q2-why');
  const mockWhyL = await measure('l', '.q2-why');
  expect(mockWhyS / mockWhyM).toBeCloseTo(0.9, 1);
  expect(mockWhyL / mockWhyM).toBeCloseTo(1.15, 1);

  await page.getByRole('button', {name: /^Note\b/}).first().click();
  const noteInput = page.locator('.mp-note-panel__input').first();
  await expect(noteInput).toBeVisible();

  const inputS = await measure('s', '.mp-note-panel__input');
  const inputM = await measure('m', '.mp-note-panel__input');
  const inputL = await measure('l', '.mp-note-panel__input');
  expect(inputS / inputM).toBeCloseTo(0.9, 1);
  expect(inputL / inputM).toBeCloseTo(1.15, 1);

  await noteInput.fill('Check serum potassium and ECG changes before insulin.');
  await page.getByRole('button', {name: /^Save & close/}).first().click();
  const notePreview = page.locator('.mp-note-preview__text').first();
  await expect(notePreview).toBeVisible();

  const previewS = await measure('s', '.mp-note-preview__text');
  const previewM = await measure('m', '.mp-note-preview__text');
  const previewL = await measure('l', '.mp-note-preview__text');
  expect(previewS / previewM).toBeCloseTo(0.9, 1);
  expect(previewL / previewM).toBeCloseTo(1.15, 1);

  const mockOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(mockOverflow).toBeLessThanOrEqual(0);
});

test('SettingsForm syncs immediately with external reading-pref events and preserves them on unrelated saves', async ({page}) => {
  await page.goto('/preview/settings');

  const themeGroup = page.getByRole('radiogroup', {name: 'Theme'});
  const sizeGroup = page.getByRole('radiogroup', {name: 'Text size'});
  await expect(themeGroup.getByRole('radio', {name: 'System'})).toHaveAttribute('aria-checked', 'true');
  await expect(sizeGroup.getByRole('radio', {name: 'M'})).toHaveAttribute('aria-checked', 'true');

  // Simulate header popover updating reading preferences without reloading Settings.
  await page.evaluate(() => {
    window.localStorage.setItem('recall.theme', 'dark');
    window.localStorage.setItem('recall.textSize', 'l');
    document.documentElement.setAttribute('data-theme', 'dark');
    document.documentElement.setAttribute('data-text-size', 'l');
    window.dispatchEvent(new Event('recall:reading-prefs-change'));
  });

  await expect(themeGroup.getByRole('radio', {name: 'Dark'})).toHaveAttribute('aria-checked', 'true');
  await expect(sizeGroup.getByRole('radio', {name: 'L'})).toHaveAttribute('aria-checked', 'true');

  // Simulate cross-tab storage event updating theme to Light and text size to S.
  await page.evaluate(() => {
    window.localStorage.setItem('recall.theme', 'light');
    window.localStorage.setItem('recall.textSize', 's');
    window.dispatchEvent(new StorageEvent('storage', {key: 'recall.theme', newValue: 'light'}));
    window.dispatchEvent(new StorageEvent('storage', {key: 'recall.textSize', newValue: 's'}));
  });

  await expect(themeGroup.getByRole('radio', {name: 'Light'})).toHaveAttribute('aria-checked', 'true');
  await expect(sizeGroup.getByRole('radio', {name: 'S'})).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 's');

  // Toggling an unrelated Settings switch must preserve the latest reading preferences.
  const marksSwitch = page.getByRole('switch', {name: /Show marks lost/i});
  await marksSwitch.click();
  await expect(marksSwitch).toHaveAttribute('aria-checked', 'true');
  await expect(themeGroup.getByRole('radio', {name: 'Light'})).toHaveAttribute('aria-checked', 'true');
  await expect(sizeGroup.getByRole('radio', {name: 'S'})).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-text-size', 's');
});

test('Clinical reading surfaces scale proportionally across S/M/L without mobile overflow and /kit toggles data-text-size', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});

  const assertScales = async (selector: string) => {
    const read = async (size: 's' | 'm' | 'l') => {
      await page.evaluate((nextSize) => {
        document.documentElement.setAttribute('data-text-size', nextSize);
      }, size);
      return page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    };
    const s = await read('s');
    const m = await read('m');
    const l = await read('l');
    expect(s / m, `${selector} S/M ratio`).toBeCloseTo(0.9, 1);
    expect(l / m, `${selector} L/M ratio`).toBeCloseTo(1.15, 1);
  };

  const assertNoOverflow = async (label: string) => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${label} horizontal overflow at 390x844 under data-text-size="l"`).toBeLessThanOrEqual(0);
  };

  // 1. /preview/study: core concept prose, trap body, trap label
  await page.goto('/preview/study');
  await expect(page.locator('.student-core').first()).toBeVisible();
  await assertScales('.student-core');
  await assertScales('.student-trap p:not(.student-trap__label)');
  await assertScales('.student-trap__label');
  await assertNoOverflow('/preview/study');

  // 2. /preview/contrast: contrast table and tell
  await page.goto('/preview/contrast');
  await expect(page.locator('.mp-contrast-table').first()).toBeVisible();
  await assertScales('.mp-contrast-table');
  await assertScales('.mp-contrast-tell');
  await assertScales('.mp-contrast-tell__body');
  await assertNoOverflow('/preview/contrast');

  // 3. /preview/bank?tab=saved and ?tab=contrast: saved stems and contrast card tells
  await page.goto('/preview/bank?tab=saved');
  await expect(page.locator('.rd-saved-row__stem').first()).toBeVisible();
  await assertScales('.rd-saved-row__stem');
  await assertNoOverflow('/preview/bank?tab=saved');

  await page.goto('/preview/bank?tab=contrast');
  await expect(page.locator('.rd-contrast-card__tell').first()).toBeVisible();
  await assertScales('.rd-contrast-card__tell');
  await assertNoOverflow('/preview/bank?tab=contrast');

  // 4. LabReferencePanel opened from FocusHeader on /preview/practice
  await page.goto('/preview/practice');
  await page.getByRole('button', {name: /Lab/i}).click();
  await expect(page.locator('.et-lab-row__unit').first()).toBeVisible();
  await assertScales('.et-lab-row:not(.et-lab-row--skeleton)');
  await assertScales('.et-lab-row__unit');
  await assertNoOverflow('LabReferencePanel');

  // 5. /kit: S / M / L toggle updates data-text-size on .kit-lab and scales specimens + AnswerStrip traps
  await page.goto('/kit');
  const kitLab = page.locator('.kit-lab');
  await expect(kitLab).toHaveAttribute('data-text-size', 'm');

  const sizeGroup = page.getByRole('group', {name: 'Reading text size'});
  const readKitSize = async (btnLabel: 'S' | 'M' | 'L', attr: 's' | 'm' | 'l', selector: string) => {
    await sizeGroup.getByRole('button', {name: btnLabel, exact: true}).click();
    await expect(kitLab).toHaveAttribute('data-text-size', attr);
    return page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  };

  for (const sel of ['.student-core', '.strip__traps p', '.strip__traps ul']) {
    const s = await readKitSize('S', 's', sel);
    const m = await readKitSize('M', 'm', sel);
    const l = await readKitSize('L', 'l', sel);
    expect(s / m, `/kit ${sel} S/M ratio`).toBeCloseTo(0.9, 1);
    expect(l / m, `/kit ${sel} L/M ratio`).toBeCloseTo(1.15, 1);
  }
});
