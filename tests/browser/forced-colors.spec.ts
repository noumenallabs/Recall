import {test, expect} from '@playwright/test';

type BorderStyleSnapshot = {
  borderTopWidth: number;
  borderRightWidth: number;
  borderBottomWidth: number;
  borderLeftWidth: number;
  borderTopStyle: string;
  borderBottomStyle: string;
  borderTopColor: string;
  borderBottomColor: string;
  outlineWidth: number;
  outlineStyle: string;
  outlineColor: string;
  backgroundColor: string;
  color: string;
};

function readVisualStyle(el: Element): BorderStyleSnapshot {
  const cs = getComputedStyle(el);
  return {
    borderTopWidth: parseFloat(cs.borderTopWidth) || 0,
    borderRightWidth: parseFloat(cs.borderRightWidth) || 0,
    borderBottomWidth: parseFloat(cs.borderBottomWidth) || 0,
    borderLeftWidth: parseFloat(cs.borderLeftWidth) || 0,
    borderTopStyle: cs.borderTopStyle,
    borderBottomStyle: cs.borderBottomStyle,
    borderTopColor: cs.borderTopColor,
    borderBottomColor: cs.borderBottomColor,
    outlineWidth: parseFloat(cs.outlineWidth) || 0,
    outlineStyle: cs.outlineStyle,
    outlineColor: cs.outlineColor,
    backgroundColor: cs.backgroundColor,
    color: cs.color,
  };
}

test.describe('Forced-colors mode (Windows High Contrast) visual cues', () => {
  test.use({forcedColors: 'active', viewport: {width: 1280, height: 800}});

  test('/preview/settings renders bordered .rd-switch tracks/thumbs and distinct on vs off states', async ({page}) => {
    await page.goto('/preview/settings');
    await page.waitForLoadState('networkidle');

    const forcedMatches = await page.evaluate(() => window.matchMedia('(forced-colors: active)').matches);
    expect(forcedMatches).toBe(true);

    const onSwitch = page.locator('.rd-switch.rd-switch--on').first();
    const offSwitch = page.locator('.rd-switch:not(.rd-switch--on)').first();
    await expect(onSwitch).toBeVisible();
    await expect(offSwitch).toBeVisible();

    const onStyle = await onSwitch.evaluate(readVisualStyle);
    const offStyle = await offSwitch.evaluate(readVisualStyle);
    const onThumb = await onSwitch.locator('.rd-switch__thumb').evaluate(readVisualStyle);
    const offThumb = await offSwitch.locator('.rd-switch__thumb').evaluate(readVisualStyle);

    // Both tracks and thumbs must have visible non-zero borders.
    expect(onStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(onStyle.borderTopStyle).toBe('solid');
    expect(offStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(offStyle.borderTopStyle).toBe('solid');
    expect(onThumb.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(offThumb.borderTopWidth).toBeGreaterThanOrEqual(2);

    // Active (.rd-switch--on) must differ visually from off switch.
    const switchDiffers =
      onStyle.borderTopColor !== offStyle.borderTopColor ||
      onStyle.backgroundColor !== offStyle.backgroundColor ||
      onThumb.borderTopColor !== offThumb.borderTopColor ||
      onThumb.backgroundColor !== offThumb.backgroundColor;
    expect(switchDiffers).toBe(true);
  });

  test('/preview/today renders active desktop nav underline and distinct due treemap tiles', async ({page}) => {
    await page.goto('/preview/today');
    await page.waitForLoadState('networkidle');

    const activeNav = page.locator('.ui-topnav__link[aria-current="page"]');
    const inactiveNav = page.locator('.ui-topnav__link:not([aria-current="page"])').first();
    await expect(activeNav).toBeVisible();
    await expect(inactiveNav).toBeVisible();

    const activeNavStyle = await activeNav.evaluate(readVisualStyle);
    const inactiveNavStyle = await inactiveNav.evaluate(readVisualStyle);

    expect(activeNavStyle.borderBottomWidth).toBeGreaterThanOrEqual(2);
    expect(activeNavStyle.borderBottomStyle).toBe('solid');
    expect(activeNavStyle.borderBottomWidth).not.toBe(inactiveNavStyle.borderBottomWidth);

    const dueTile = page.locator('.h2-treemap__tile--due').first();
    await expect(dueTile).toBeVisible();
    const dueStyle = await dueTile.evaluate(readVisualStyle);
    expect(dueStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(dueStyle.borderTopStyle).toBe('solid');
    expect(dueStyle.outlineWidth).toBeGreaterThanOrEqual(1);
    expect(dueStyle.outlineStyle).toBe('solid');

    const regularTile = page.locator('.h2-treemap__tile:not(.h2-treemap__tile--due)').first();
    if ((await regularTile.count()) > 0) {
      const regStyle = await regularTile.evaluate(readVisualStyle);
      expect(regStyle.borderTopWidth).toBeGreaterThanOrEqual(1);
      const tileDiffers =
        dueStyle.borderTopWidth !== regStyle.borderTopWidth ||
        dueStyle.borderTopColor !== regStyle.borderTopColor ||
        dueStyle.outlineWidth !== regStyle.outlineWidth;
      expect(tileDiffers).toBe(true);
    }
  });

  test('/preview/practice renders bordered progress segments and distinct selected option state', async ({page}) => {
    await page.goto('/preview/practice');
    await page.waitForLoadState('networkidle');

    const currentSeg = page.locator('.q2-header__seg[data-state="current"]').first();
    const upcomingSeg = page.locator('.q2-header__seg:not([data-state="current"]):not([data-state="done"])').first();
    await expect(currentSeg).toBeVisible();
    await expect(upcomingSeg).toBeVisible();

    const currentSegStyle = await currentSeg.evaluate(readVisualStyle);
    const upcomingSegStyle = await upcomingSeg.evaluate(readVisualStyle);

    expect(currentSegStyle.borderTopWidth).toBeGreaterThanOrEqual(1);
    expect(upcomingSegStyle.borderTopWidth).toBeGreaterThanOrEqual(1);
    const segDiffers =
      currentSegStyle.borderTopColor !== upcomingSegStyle.borderTopColor ||
      currentSegStyle.outlineWidth !== upcomingSegStyle.outlineWidth ||
      currentSegStyle.backgroundColor !== upcomingSegStyle.backgroundColor;
    expect(segDiffers).toBe(true);

    // Selecting an option produces a visible border/outline distinct from idle options.
    const firstOption = page.locator('.ui-option').first();
    const secondOption = page.locator('.ui-option').nth(1);
    await firstOption.click();
    await expect(firstOption).toHaveAttribute('data-state', 'selected');

    const selectedOptStyle = await firstOption.evaluate(readVisualStyle);
    const idleOptStyle = await secondOption.evaluate(readVisualStyle);

    expect(selectedOptStyle.borderTopWidth).toBeGreaterThanOrEqual(1);
    expect(selectedOptStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(selectedOptStyle.outlineStyle).toBe('solid');
    const optDiffers =
      selectedOptStyle.outlineWidth !== idleOptStyle.outlineWidth ||
      selectedOptStyle.borderTopColor !== idleOptStyle.borderTopColor;
    expect(optDiffers).toBe(true);
  });

  test('/preview/onboarding distinguishes selected card from unselected cards', async ({page}) => {
    await page.goto('/preview/onboarding');
    await page.waitForLoadState('networkidle');

    const selectedCard = page.locator('.onboard-card[data-selected="true"]').first();
    const unselectedCard = page.locator('.onboard-card:not([data-selected="true"])').first();
    await expect(selectedCard).toBeVisible();
    await expect(unselectedCard).toBeVisible();

    const selectedStyle = await selectedCard.evaluate(readVisualStyle);
    const unselectedStyle = await unselectedCard.evaluate(readVisualStyle);

    expect(selectedStyle.borderTopWidth).toBeGreaterThanOrEqual(1);
    expect(selectedStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(selectedStyle.outlineStyle).toBe('solid');
    const cardDiffers =
      selectedStyle.outlineWidth !== unselectedStyle.outlineWidth ||
      selectedStyle.borderTopColor !== unselectedStyle.borderTopColor;
    expect(cardDiffers).toBe(true);
  });

  test('/preview/mock renders visible borders on setup cards, options, progress bar, and marked palette cells', async ({page}) => {
    await page.goto('/preview/mock');
    await page.waitForLoadState('networkidle');

    // Setup screen uses .onboard-card[data-selected="true"] for the active exam profile.
    const selectedProfile = page.locator('.onboard-card[data-selected="true"]').first();
    const unselectedProfile = page.locator('.onboard-card:not([data-selected="true"])').first();
    await expect(selectedProfile).toBeVisible();
    await expect(unselectedProfile).toBeVisible();
    const selectedProfileStyle = await selectedProfile.evaluate(readVisualStyle);
    const unselectedProfileStyle = await unselectedProfile.evaluate(readVisualStyle);
    expect(selectedProfileStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(selectedProfileStyle.outlineWidth).not.toBe(unselectedProfileStyle.outlineWidth);

    // Start the mock simulation.
    await page.getByRole('button', {name: /Start .* simulation/i}).click();

    const firstOption = page.locator('.ui-option').first();
    await expect(firstOption).toBeVisible();
    await firstOption.click();

    const selectedStyle = await firstOption.evaluate(readVisualStyle);
    expect(selectedStyle.borderTopWidth).toBeGreaterThanOrEqual(1);
    expect(selectedStyle.outlineWidth).toBeGreaterThanOrEqual(2);

    // Check progress bar if present.
    const progressTrack = page.locator('.q2-header__bar, .ui-progress').first();
    if ((await progressTrack.count()) > 0 && (await progressTrack.isVisible())) {
      const trackStyle = await progressTrack.evaluate(readVisualStyle);
      expect(trackStyle.borderTopWidth).toBeGreaterThanOrEqual(1);
      expect(trackStyle.borderTopStyle).toBe('solid');
    }

    // Mark current question for review if button is present and inspect palette cell.
    const markBtn = page.getByRole('button', {name: /Mark for review|Flag/i});
    if ((await markBtn.count()) > 0 && (await markBtn.first().isVisible())) {
      await markBtn.first().click();
    }

    const paletteToggle = page.getByRole('button', {name: /Palette|Question list|Jump/i});
    if ((await paletteToggle.count()) > 0 && (await paletteToggle.first().isVisible())) {
      await paletteToggle.first().click();
    }

    const markedCell = page.locator('.mp-palette__cell[data-marked="true"]').first();
    if ((await markedCell.count()) > 0 && (await markedCell.isVisible())) {
      const markedStyle = await markedCell.evaluate(readVisualStyle);
      expect(markedStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
      expect(markedStyle.borderTopStyle).toBe('dashed');
      expect(markedStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    }
  });
});
