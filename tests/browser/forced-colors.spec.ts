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
  outlineOffset: number;
  backgroundColor: string;
  color: string;
  textDecorationLine: string;
  textDecorationStyle: string;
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
    outlineOffset: parseFloat(cs.outlineOffset) || 0,
    backgroundColor: cs.backgroundColor,
    color: cs.color,
    textDecorationLine: cs.textDecorationLine,
    textDecorationStyle: cs.textDecorationStyle,
  };
}

function statesDiffer(a: BorderStyleSnapshot, b: BorderStyleSnapshot): boolean {
  return (
    a.borderTopWidth !== b.borderTopWidth ||
    a.borderTopStyle !== b.borderTopStyle ||
    a.borderTopColor !== b.borderTopColor ||
    a.borderBottomWidth !== b.borderBottomWidth ||
    a.borderBottomStyle !== b.borderBottomStyle ||
    a.borderBottomColor !== b.borderBottomColor ||
    a.outlineWidth !== b.outlineWidth ||
    a.outlineStyle !== b.outlineStyle ||
    a.outlineColor !== b.outlineColor ||
    a.backgroundColor !== b.backgroundColor ||
    a.color !== b.color
  );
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

  test('/preview/mock renders visible borders on options, progress bar, and marked palette cells', async ({page}) => {
    await page.goto('/preview/mock?mode=server');
    await page.waitForLoadState('networkidle');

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

  test('/preview/bank renders distinct active SegmentedTabs and separated keyboard focus ring', async ({page}) => {
    await page.goto('/preview/bank');
    await page.waitForLoadState('networkidle');

    const activeTab = page.locator('.ui-segmented__item[data-active="true"], .ui-segmented__item[aria-selected="true"], .ui-segmented__item[aria-current="page"]').first();
    const inactiveTab = page.locator('.ui-segmented__item:not([data-active="true"]):not([aria-selected="true"]):not([aria-current="page"])').first();
    await expect(activeTab).toBeVisible();
    await expect(inactiveTab).toBeVisible();

    const activeStyle = await activeTab.evaluate(readVisualStyle);
    const inactiveStyle = await inactiveTab.evaluate(readVisualStyle);

    expect(activeStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(activeStyle.borderTopWidth).toBeGreaterThan(inactiveStyle.borderTopWidth);
    expect(statesDiffer(activeStyle, inactiveStyle)).toBe(true);

    // Keyboard focus on the active tab must render a separated outer focus ring.
    await page.keyboard.press('Tab');
    await activeTab.focus();
    expect(await activeTab.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    const focusedStyle = await activeTab.evaluate(readVisualStyle);
    expect(focusedStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(focusedStyle.outlineStyle).toBe('solid');
    expect(focusedStyle.outlineOffset).toBeGreaterThanOrEqual(2);
  });

  test('/preview/practice renders distinct reading SegmentedTabs, ConfidenceStrip, ExamTools triggers, and calculator operator keys', async ({page}) => {
    await page.goto('/preview/practice');
    await page.waitForLoadState('networkidle');

    // 1. Reading controls SegmentedTabs (.q2-reading__segmented)
    const readingBtn = page.getByRole('button', {name: 'Reading controls'});
    await expect(readingBtn).toBeVisible();
    await readingBtn.click();

    const activeReadingTab = page.locator('.q2-reading__segmented .ui-segmented__item[data-active="true"], .q2-reading__segmented .ui-segmented__item[aria-checked="true"]').first();
    const inactiveReadingTab = page.locator('.q2-reading__segmented .ui-segmented__item:not([data-active="true"]):not([aria-checked="true"])').first();
    await expect(activeReadingTab).toBeVisible();
    await expect(inactiveReadingTab).toBeVisible();

    const activeReadingStyle = await activeReadingTab.evaluate(readVisualStyle);
    const inactiveReadingStyle = await inactiveReadingTab.evaluate(readVisualStyle);
    expect(activeReadingStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(statesDiffer(activeReadingStyle, inactiveReadingStyle)).toBe(true);

    await page.keyboard.press('Escape');

    // 2. ConfidenceStrip (.q2-confidence__option[aria-checked="true"])
    const firstOption = page.locator('.ui-option').first();
    await firstOption.click();

    const confidenceGroup = page.locator('.q2-confidence');
    await expect(confidenceGroup).toBeVisible();
    const sureBtn = confidenceGroup.locator('.q2-confidence__option').first();
    const otherConfBtn = confidenceGroup.locator('.q2-confidence__option').nth(1);
    await sureBtn.click();
    await expect(sureBtn).toHaveAttribute('aria-checked', 'true');
    await expect(otherConfBtn).toHaveAttribute('aria-checked', 'false');

    const checkedConfStyle = await sureBtn.evaluate(readVisualStyle);
    const uncheckedConfStyle = await otherConfBtn.evaluate(readVisualStyle);
    expect(checkedConfStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(checkedConfStyle.borderTopWidth).toBeGreaterThan(uncheckedConfStyle.borderTopWidth);
    expect(statesDiffer(checkedConfStyle, uncheckedConfStyle)).toBe(true);

    await page.keyboard.press('Tab');
    await sureBtn.focus();
    expect(await sureBtn.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    const focusedConfStyle = await sureBtn.evaluate(readVisualStyle);
    expect(focusedConfStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(focusedConfStyle.outlineStyle).toBe('solid');
    expect(focusedConfStyle.outlineOffset).toBeGreaterThanOrEqual(2);

    // 3. ExamTools triggers (.et-trigger[aria-pressed="true"]) and calculator operator keys (.et-calc-key--op[aria-pressed="true"])
    const labsTrigger = page.getByRole('button', {name: 'Labs', exact: true});
    const calcTrigger = page.getByRole('button', {name: 'Calc', exact: true});
    await expect(labsTrigger).toBeVisible();
    await expect(calcTrigger).toBeVisible();

    await calcTrigger.click();
    await expect(calcTrigger).toHaveAttribute('aria-pressed', 'true');
    await expect(labsTrigger).toHaveAttribute('aria-pressed', 'false');

    const pressedTriggerStyle = await calcTrigger.evaluate(readVisualStyle);
    const idleTriggerStyle = await labsTrigger.evaluate(readVisualStyle);
    expect(pressedTriggerStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(pressedTriggerStyle.borderTopWidth).toBeGreaterThan(idleTriggerStyle.borderTopWidth);
    expect(statesDiffer(pressedTriggerStyle, idleTriggerStyle)).toBe(true);

    // Enter "5 +" in the calculator to press the '+' operator key.
    await page.locator('.et-calc-body').getByRole('button', {name: '5', exact: true}).click();
    const plusKey = page.locator('.et-calc-key--op').filter({hasText: '+'}).first();
    const minusKey = page.locator('.et-calc-key--op').filter({hasText: '−'}).first();
    await plusKey.click();
    await expect(plusKey).toHaveAttribute('aria-pressed', 'true');
    await expect(minusKey).toHaveAttribute('aria-pressed', 'false');

    const pressedOpStyle = await plusKey.evaluate(readVisualStyle);
    const idleOpStyle = await minusKey.evaluate(readVisualStyle);
    expect(pressedOpStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(pressedOpStyle.borderTopWidth).toBeGreaterThan(idleOpStyle.borderTopWidth);
    expect(statesDiffer(pressedOpStyle, idleOpStyle)).toBe(true);

    await page.keyboard.press('Tab');
    await plusKey.focus();
    expect(await plusKey.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    const focusedOpStyle = await plusKey.evaluate(readVisualStyle);
    expect(focusedOpStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(focusedOpStyle.outlineStyle).toBe('solid');
    expect(focusedOpStyle.outlineOffset).toBeGreaterThanOrEqual(2);

    await page.keyboard.press('Escape');
  });

  test('/preview/practice renders distinct HighlightableStem tool, anchor, in-range, mark, revealed highlights, and findings', async ({page}) => {
    await page.goto('/preview/practice');
    await page.waitForLoadState('networkidle');

    const stemBtn = page.locator('.mp-stem-tool-btn').first();
    await expect(stemBtn).toBeVisible();
    const idleBtnStyle = await stemBtn.evaluate(readVisualStyle);

    // Enable highlight mode.
    await stemBtn.click();
    await expect(stemBtn).toHaveAttribute('aria-pressed', 'true');
    const pressedBtnStyle = await stemBtn.evaluate(readVisualStyle);
    expect(pressedBtnStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(pressedBtnStyle.borderTopWidth).toBeGreaterThan(idleBtnStyle.borderTopWidth);
    expect(statesDiffer(pressedBtnStyle, idleBtnStyle)).toBe(true);

    // Verify separated keyboard focus on active highlight tool button.
    await page.keyboard.press('Tab');
    await stemBtn.focus();
    expect(await stemBtn.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    const focusedBtnStyle = await stemBtn.evaluate(readVisualStyle);
    expect(focusedBtnStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(focusedBtnStyle.outlineOffset).toBeGreaterThanOrEqual(2);

    // Select a start word (anchor), then move focus to a later word to inspect in-range preview.
    const words = page.locator('.mp-stem-word');
    const firstWord = words.nth(0);
    const secondWord = words.nth(1);
    const thirdWord = words.nth(2);
    const plainWord = words.nth(5);
    await expect(plainWord).toBeVisible();
    const plainWordStyle = await plainWord.evaluate(readVisualStyle);

    await firstWord.click();
    await expect(firstWord).toHaveClass(/mp-stem-word--anchor/);
    await thirdWord.focus();
    await expect(secondWord).toHaveClass(/mp-stem-word--in-range/);

    const anchorStyle = await firstWord.evaluate(readVisualStyle);
    const inRangeStyle = await secondWord.evaluate(readVisualStyle);
    expect(anchorStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(anchorStyle.borderBottomWidth).toBeGreaterThanOrEqual(2);
    expect(inRangeStyle.borderBottomWidth).toBeGreaterThanOrEqual(2);
    expect(inRangeStyle.borderBottomStyle).toBe('dashed');
    expect(statesDiffer(anchorStyle, plainWordStyle)).toBe(true);
    expect(statesDiffer(inRangeStyle, plainWordStyle)).toBe(true);
    expect(statesDiffer(anchorStyle, inRangeStyle)).toBe(true);

    // Finalize highlight range by clicking the third word.
    await thirdWord.click();
    await expect(firstWord).toHaveClass(/mp-stem-word--highlighted/);
    const highlightedWordStyle = await firstWord.evaluate(readVisualStyle);
    expect(highlightedWordStyle.borderBottomWidth).toBeGreaterThanOrEqual(2);
    expect(highlightedWordStyle.borderBottomStyle).toBe('solid');
    expect(statesDiffer(highlightedWordStyle, plainWordStyle)).toBe(true);
    expect(statesDiffer(highlightedWordStyle, inRangeStyle)).toBe(true);

    // Exit highlight mode to inspect <mark class="mp-stem-highlight">.
    await stemBtn.click();
    const markEl = page.locator('.mp-stem-highlight').first();
    await expect(markEl).toBeVisible();
    const markStyle = await markEl.evaluate(readVisualStyle);
    expect(markStyle.borderBottomWidth).toBeGreaterThanOrEqual(2);
    expect(markStyle.borderBottomStyle).toBe('solid');
    expect(statesDiffer(markStyle, plainWordStyle)).toBe(true);

    // Answer and check the question to inspect revealed highlights and .mp-finding underlines.
    await page.locator('.ui-option').first().click();
    await page.locator('.q2-confidence__option').first().click();
    const checkBtn = page.getByRole('button', {name: /Check answer/i});
    await checkBtn.click();

    // The learner's highlight stays (and stays removable) once the answer is shown.
    await expect(page.locator('.student-reveal__verdict')).toBeVisible();
    const revealedHighlight = page.locator('.mp-stem-highlight').first();
    await expect(revealedHighlight).toBeVisible();
    const revealedStyle = await revealedHighlight.evaluate(readVisualStyle);
    expect(revealedStyle.borderBottomWidth).toBeGreaterThanOrEqual(2);
    expect(revealedStyle.borderBottomStyle).toBe('solid');

    const findingOnly = page.locator('.mp-finding:not(.mp-stem-highlight)').first();
    if ((await findingOnly.count()) > 0 && (await findingOnly.isVisible())) {
      const findingStyle = await findingOnly.evaluate(readVisualStyle);
      expect(findingStyle.textDecorationLine).toContain('underline');
      expect(findingStyle.borderBottomWidth).toBe(0);
      expect(statesDiffer(revealedStyle, findingStyle)).toBe(true);
    }
  });

  test('/preview/mock-review renders distinct active BookmarkTagBar chips and focus ring', async ({page}) => {
    await page.goto('/preview/mock-review');
    await page.waitForLoadState('networkidle');

    // Open or ensure a bookmark tag bar is visible (bookmark a question if needed).
    const saveBtn = page.locator('.mp-save-btn').first();
    if ((await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
      if ((await saveBtn.getAttribute('aria-pressed')) !== 'true') {
        await saveBtn.click();
      }
    }

    const inactiveChip = page.locator('.mp-tag-chip:not(.mp-tag-chip--on):not(.mp-tag-chip--new)').first();
    await expect(inactiveChip).toBeVisible();
    const idleChipStyle = await inactiveChip.evaluate(readVisualStyle);

    await inactiveChip.click();
    const activeChip = page.locator('.mp-tag-chip--on, .mp-tag-chip[aria-pressed="true"]').first();
    await expect(activeChip).toBeVisible();
    const activeChipStyle = await activeChip.evaluate(readVisualStyle);

    expect(activeChipStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(activeChipStyle.borderTopWidth).toBeGreaterThan(idleChipStyle.borderTopWidth);
    expect(statesDiffer(activeChipStyle, idleChipStyle)).toBe(true);

    await page.keyboard.press('Tab');
    await activeChip.focus();
    expect(await activeChip.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    const focusedChipStyle = await activeChip.evaluate(readVisualStyle);
    expect(focusedChipStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(focusedChipStyle.outlineStyle).toBe('solid');
    expect(focusedChipStyle.outlineOffset).toBeGreaterThanOrEqual(2);
  });

  test('/preview/progress renders distinct CountdownPlanner presets, showCheck=false Chips, and rest/heavy day cells when selected', async ({page}) => {
    await page.goto('/preview/progress');
    await page.waitForLoadState('networkidle');

    // 1. Presets (Chips)
    const presetBtns = page.locator('.ms2-planner__presets .ui-chip[aria-pressed]');
    await expect(presetBtns.first()).toBeVisible();
    await presetBtns.nth(1).click(); // "Light weekdays" creates heavy + rest/light contrast
    await expect(presetBtns.nth(1)).toHaveAttribute('data-selected', 'true');
    await expect(presetBtns.nth(0)).toHaveAttribute('data-selected', 'false');

    const activePresetStyle = await presetBtns.nth(1).evaluate(readVisualStyle);
    const inactivePresetStyle = await presetBtns.nth(0).evaluate(readVisualStyle);
    expect(activePresetStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(activePresetStyle.borderTopWidth).toBeGreaterThan(inactivePresetStyle.borderTopWidth);
    expect(statesDiffer(activePresetStyle, inactivePresetStyle)).toBe(true);

    // 2. Day cells (.ms2-planner__day-cell) including normal, heavy, and rest states when selected
    const dayCells = page.locator('.ms2-planner__day-cell');
    await expect(dayCells.first()).toBeVisible();

    // Select day 0 and mark it as Rest, select day 1 and mark it as Heavy (120 min), leave day 2 unselected.
    const day0 = dayCells.nth(0);
    const day1 = dayCells.nth(1);
    const day2 = dayCells.nth(2);

    await day0.click();
    await expect(day0).toHaveAttribute('data-selected', 'true');
    const restChip = page.locator('.ms2-planner__day-editor .ui-chip').filter({hasText: /^Rest$/}).first();
    await restChip.click();
    await expect(day0).toHaveAttribute('data-rest', 'true');

    // 3. Chip (showCheck={false}) in CountdownPlanner day editor
    const activeChip = page.locator('.ms2-planner__day-editor .ui-chip[aria-pressed="true"]').first();
    const inactiveChip = page.locator('.ms2-planner__day-editor .ui-chip[aria-pressed="false"]').first();
    await expect(activeChip).toBeVisible();
    await expect(inactiveChip).toBeVisible();
    const activeChipStyle = await activeChip.evaluate(readVisualStyle);
    const inactiveChipStyle = await inactiveChip.evaluate(readVisualStyle);
    expect(activeChipStyle.borderTopWidth).toBeGreaterThanOrEqual(2);
    expect(activeChipStyle.borderTopWidth).toBeGreaterThan(inactiveChipStyle.borderTopWidth);
    expect(statesDiffer(activeChipStyle, inactiveChipStyle)).toBe(true);

    // Verify selected Rest day preserves dashed border alongside Highlight outline.
    const selectedRestStyle = await day0.evaluate(readVisualStyle);
    const unselectedDayStyle = await day2.evaluate(readVisualStyle);
    expect(selectedRestStyle.borderTopStyle).toBe('dashed');
    expect(selectedRestStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(selectedRestStyle.outlineStyle).toBe('solid');
    expect(statesDiffer(selectedRestStyle, unselectedDayStyle)).toBe(true);

    // Select day 1 and set it to 120 min (data-heavy="true") to verify heavy structural border when selected.
    await day1.click();
    const heavyChip = page.locator('.ms2-planner__day-editor .ui-chip').filter({hasText: '120 min'}).first();
    await heavyChip.click();
    await expect(day1).toHaveAttribute('data-heavy', 'true');
    await expect(day1).toHaveAttribute('data-selected', 'true');

    const selectedHeavyStyle = await day1.evaluate(readVisualStyle);
    expect(selectedHeavyStyle.borderTopStyle).toBe('double');
    expect(selectedHeavyStyle.borderTopWidth).toBeGreaterThanOrEqual(4);
    expect(selectedHeavyStyle.outlineWidth).toBeGreaterThanOrEqual(2);
    expect(selectedHeavyStyle.outlineOffset).toBeLessThan(0);
    expect(selectedHeavyStyle.borderTopStyle).not.toBe(selectedRestStyle.borderTopStyle);

    // Keyboard focus on the selected day cell must move the focus ring outside (positive outlineOffset).
    await page.keyboard.press('Tab');
    await day1.focus();
    expect(await day1.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
    const focusedDayStyle = await day1.evaluate(readVisualStyle);
    expect(focusedDayStyle.outlineWidth).toBeGreaterThanOrEqual(3);
    expect(focusedDayStyle.outlineStyle).toBe('solid');
    expect(focusedDayStyle.outlineOffset).toBeGreaterThanOrEqual(2);
    expect(focusedDayStyle.outlineOffset).not.toBe(selectedHeavyStyle.outlineOffset);
  });
});
