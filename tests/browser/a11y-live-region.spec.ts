import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('WCAG 2.2 live-region, Field validation, and focus handoff', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('root layout mounts a single polite and assertive live region pair without duplicates', async ({page}) => {
    await page.goto('/preview/paused');
    await expect(page.locator('[data-live-region="polite"]')).toHaveCount(1);
    await expect(page.locator('[data-live-region="assertive"]')).toHaveCount(1);
    await expect(page.locator('[data-live-region="polite"]')).toHaveAttribute('role', 'status');
    await expect(page.locator('[data-live-region="assertive"]')).toHaveAttribute('role', 'alert');
  });

  test('SuspendedItemsList names each Resume button, announces restore politely, and hands off focus', async ({page}) => {
    await page.goto('/preview/paused');

    const buttons = page.locator('button[data-unsuspend-id]');
    const initialCount = await buttons.count();
    expect(initialCount).toBeGreaterThanOrEqual(2);

    // Every Resume button must expose a concept-specific accessible name.
    const names: string[] = [];
    for (let i = 0; i < initialCount; i += 1) {
      const ariaLabel = await buttons.nth(i).getAttribute('aria-label');
      expect(ariaLabel).toBeTruthy();
      expect(ariaLabel).toMatch(/^Resume .+/);
      names.push(ariaLabel!);
    }
    expect(new Set(names).size).toBe(initialCount);

    // Click first button -> focus should move to the next remaining button, and polite region announces restoration.
    const secondId = await buttons.nth(1).getAttribute('data-unsuspend-id');
    await buttons.nth(0).click();
    await expect(page.locator('[data-live-region="polite"]')).toContainText(/Restored .+ to practice\./);
    const activeAfterFirst = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.unsuspendId ?? null);
    expect(activeAfterFirst).toBe(secondId);

    // Restore remaining items until empty -> focus must land on the "Back to practice" link.
    let remaining = await buttons.count();
    while (remaining > 0) {
      await buttons.last().click();
      remaining -= 1;
      await expect(buttons).toHaveCount(remaining);
    }
    await expect(page.getByRole('link', {name: 'Back to practice'})).toBeFocused();
  });

  test('BankHub Saved tab announces loading and removal, and hands off focus on Unsave', async ({page}) => {
    await page.goto('/preview/bank?tab=saved');

    const unsaveButtons = page.getByRole('button', {name: /^Unsave /});
    await expect(unsaveButtons.first()).toBeVisible();
    await expect(page.locator('[data-live-region="polite"]')).toContainText(/Loaded \d+ saved question/);

    const count = await unsaveButtons.count();
    expect(count).toBeGreaterThanOrEqual(2);

    // Unsave first item -> polite announcement + focus moves to the next Unsave button.
    const secondLabel = await unsaveButtons.nth(1).getAttribute('aria-label');
    await unsaveButtons.nth(0).click();
    await expect(page.locator('[data-live-region="polite"]')).toContainText(/Removed .+ from saved questions\./);
    await expect(unsaveButtons.first()).toHaveAttribute('aria-label', secondLabel!);
    await expect(unsaveButtons.first()).toBeFocused();

    // Unsave remaining items -> focus lands on the empty-state fallback control.
    let remaining = await unsaveButtons.count();
    while (remaining > 0) {
      await unsaveButtons.last().click();
      remaining -= 1;
      await expect(unsaveButtons).toHaveCount(remaining);
    }
    await expect(page.getByRole('button', {name: 'Browse subjects'})).toBeFocused();
  });

  test('BankHub Contrast cards announces chip clicks immediately and search queries after 300ms debounce', async ({page}) => {
    await page.goto('/preview/bank?tab=contrast');

    const polite = page.locator('[data-live-region="polite"]');
    await expect(polite).toHaveText('');

    // Click Medicine chip -> immediate polite announcement.
    await page.getByRole('button', {name: /^Medicine/}).click();
    await expect(polite).toHaveText('1 contrast card shown.');

    // Type non-matching query -> debounced polite empty-state announcement.
    const search = page.getByRole('searchbox', {name: 'Search contrast cards'});
    await search.fill('no-such-contrast-xyz');
    await expect(polite).toContainText('No contrast cards match');

    // Clear filters -> announces full count.
    await page.getByRole('button', {name: 'Clear filters'}).click();
    await expect(polite).toHaveText('2 contrast cards shown.');
  });

  test('BankHub Notes tab loads personal notes, searches, edits, and hands off focus on Clear', async ({page}) => {
    await page.goto('/preview/bank?tab=notes');

    const polite = page.locator('[data-live-region="polite"]');
    const editButtons = page.getByRole('button', {name: /^Edit note for /});
    await expect(editButtons.first()).toBeVisible();
    await expect(polite).toContainText(/Loaded \d+ of \d+ personal note/);

    // Search filters server-backed notes list.
    const search = page.getByRole('searchbox', {name: 'Search personal notes'});
    await search.fill('Glucagon');
    await expect(editButtons).toHaveCount(1);
    await expect(page.getByText('Beta-blocker vs calcium channel blocker overdose')).toBeVisible();

    // Clear search restores full list.
    await page.getByRole('button', {name: 'Clear search'}).click();
    await expect(editButtons).toHaveCount(3);

    // Edit and clear first note -> removes row, announces clearance, and moves focus to next Edit note button.
    const secondLabel = await editButtons.nth(1).getAttribute('aria-label');
    await editButtons.nth(0).click();
    await page.getByRole('button', {name: 'Clear'}).click();
    await expect(polite).toContainText(/Note cleared\.|Cleared note for /);
    await expect(editButtons).toHaveCount(2);
    await expect(editButtons.first()).toHaveAttribute('aria-label', secondLabel!);
    await expect(editButtons.first()).toBeFocused();
  });

  test('BulkImportReview links unmatched subject select via aria-invalid and aria-describedby and announces assertively', async ({page}) => {
    await page.goto('/preview/log');

    // Step 1: pick platform, fill required test name, and advance to Step 2.
    await page.getByRole('radio', {name: 'Marrow'}).click();
    await page.locator('#log-test-name').fill('GT-12');
    await page.getByRole('button', {name: /Next: mark the questions you missed/i}).click();

    // Switch to Bulk import mode and paste an unmatched topic.
    await page.getByRole('tab', {name: /Bulk import/i}).click();
    await page.locator('#gt-bulk-textarea').fill('ZzzUnmatchedRareEponymXYZ');
    await page.getByRole('button', {name: /Match concepts/i}).click();

    // Unmatched rows start deselected; selecting the row triggers needsSubject validation.
    await page.locator('.rd-bulk-check input[type="checkbox"]').first().check();

    // Subject select for the selected unmatched row must expose aria-invalid="true" and aria-describedby.
    const subjectSelect = page.locator('.rd-bulk-field--select select[id^="bulk-subject-"]').first();
    await expect(subjectSelect).toBeVisible();
    await expect(subjectSelect).toHaveAttribute('aria-invalid', 'true');
    const describedBy = await subjectSelect.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    await expect(page.locator(`#${describedBy}`)).toContainText('Choose a subject or deselect this row.');

    // Footer error must not use role="status", and assertive live region must announce the error.
    await expect(page.locator('.rd-bulk-review__footer p[role="status"]')).toHaveCount(0);
    await expect(page.locator('[data-live-region="assertive"]')).toContainText(/unmatched selected row/);

    // Choosing a subject clears aria-invalid, and saving announces completion politely.
    await subjectSelect.selectOption('Medicine');
    await expect(subjectSelect).not.toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', {name: /Save 1 trap/i}).click();
    await expect(page.locator('[data-live-region="polite"]')).toContainText(/Added 1 trap from bulk import\./);
  });

  test('HighlightableStem supports keyboard-only highlighting, two-step Escape, focus handoff, and polite announcements', async ({page}) => {
    await page.goto('/preview/practice', {waitUntil: 'networkidle'});

    const polite = page.locator('[data-live-region="polite"]');
    const toggleBtn = page.getByRole('button', {name: /Highlight text/i});
    await expect(toggleBtn).toBeVisible();
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(toggleBtn).toHaveAttribute('aria-keyshortcuts', 'Shift+H');
    await expect(page.getByRole('button', {name: 'Clear highlights'})).toHaveCount(0);

    // Toggle highlight mode via Shift+H
    await page.keyboard.press('Shift+H');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(polite).toContainText('Highlight mode on.');

    // Roving tabIndex composite container with linked helper instructions
    const modeContainer = page.locator('[data-highlight-mode="true"]');
    await expect(modeContainer).toBeVisible();
    const describedBy = await modeContainer.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    await expect(page.locator(`#${describedBy}`)).toContainText('Select a start word and an end word');

    // First word token should receive focus and only one word token should have tabIndex="0"
    const words = modeContainer.locator('[data-word-index]');
    const wordCount = await words.count();
    expect(wordCount).toBeGreaterThanOrEqual(6);
    await expect(words.nth(0)).toBeFocused();
    await expect(modeContainer.locator('[data-word-index][tabindex="0"]')).toHaveCount(1);

    // Navigate with ArrowRight, ArrowLeft, End, Home
    await page.keyboard.press('ArrowRight');
    await expect(words.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(words.nth(wordCount - 1)).toBeFocused();
    await page.keyboard.press('Home');
    await expect(words.nth(0)).toBeFocused();

    // Highlight first two words ("Fixture question") using Enter + ArrowRight + Enter
    await page.keyboard.press('Enter');
    await expect(words.nth(0)).toHaveAttribute('data-anchor', 'true');
    await expect(polite).toContainText(/Start word "Fixture" selected/);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(polite).toContainText(/Highlighted "Fixture question"\./);
    await expect(page.getByRole('button', {name: 'Clear highlights'})).toBeVisible();

    // Highlight last two words ("placeholder answer") using End + Space + ArrowLeft + Space
    await page.keyboard.press('End');
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    await expect(polite).toContainText(/Highlighted "placeholder answer"\./);

    // Set a pending anchor and verify two-step Escape: first cancels anchor, second exits highlight mode & focuses toggle button
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await expect(words.nth(0)).toHaveAttribute('data-anchor', 'true');
    await page.keyboard.press('Escape');
    await expect(modeContainer).toBeVisible();
    await expect(words.nth(0)).not.toHaveAttribute('data-anchor', 'true');
    await expect(polite).toContainText('Highlight start canceled.');

    await page.keyboard.press('Escape');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(toggleBtn).toBeFocused();
    await expect(polite).toContainText('Highlight mode off.');

    // Two <mark> highlights should exist; removing the first via keyboard moves focus to the next <mark>
    const marks = page.locator('mark.mp-stem-highlight[data-highlight-index]');
    await expect(marks).toHaveCount(2);
    await marks.nth(0).focus();
    await page.keyboard.press('Delete');
    await expect(marks).toHaveCount(1);
    await expect(polite).toContainText(/Removed highlight "Fixture question"\./);
    await expect(marks.nth(0)).toBeFocused();

    // Removing the last remaining <mark> via keyboard restores focus to the Highlight text button
    await page.keyboard.press('Enter');
    await expect(marks).toHaveCount(0);
    await expect(polite).toContainText(/Removed highlight "placeholder answer"\./);
    await expect(toggleBtn).toBeFocused();
  });

  test('HighlightableStem supports single-pointer click highlighting, Clear highlights, and passes axe-core', async ({page}) => {
    await page.goto('/preview/practice');

    const polite = page.locator('[data-live-region="polite"]');
    const toggleBtn = page.getByRole('button', {name: /Highlight text/i});

    // Enter highlight mode by clicking the button, then highlight with two single clicks (no dragging)
    await toggleBtn.click();
    const modeContainer = page.locator('[data-highlight-mode="true"]');
    const words = modeContainer.locator('[data-word-index]');
    await words.nth(0).click();
    await words.nth(2).click();
    await expect(polite).toContainText(/Highlighted /);

    // Run axe-core while highlight mode is active with an existing highlight and active anchor
    await words.nth(4).click();
    const axe = await new AxeBuilder({page}).include('.student-stem').analyze();
    expect(axe.violations).toEqual([]);

    // Clear all highlights via Clear highlights button
    const clearBtn = page.getByRole('button', {name: 'Clear highlights'});
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();
    await expect(clearBtn).toHaveCount(0);
    await expect(polite).toContainText('Cleared all highlights.');
    await expect(toggleBtn).toBeFocused();

    // Exit highlight mode and verify drag-to-highlight still works when highlight mode is off
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    await page.evaluate(() => {
      const stemEl = document.querySelector('.mp-stem-text--highlightable');
      const textNode = stemEl?.firstChild;
      if (stemEl && textNode && textNode.nodeType === Node.TEXT_NODE) {
        const range = document.createRange();
        range.setStart(textNode, 0);
        range.setEnd(textNode, 7);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    });
    await page.locator('.mp-stem-text--highlightable').dispatchEvent('mouseup');
    await expect(page.locator('mark.mp-stem-highlight')).toHaveCount(1);
    await expect(polite).toContainText(/Highlighted "Fixture"\./);

    // Reveal the answer and verify revealed stem renders read-only without the highlight toolbar
    await page.locator('.mp-option-wrap button').first().click();
    await page.getByRole('radio', {name: /^Sure/i}).click();
    await page.getByRole('button', {name: /Check answer/i}).click();
    await expect(page.getByRole('button', {name: /Highlight text/i})).toHaveCount(0);
  });

  test('HighlightableStem works in a timed mock (/preview/mock) with Shift+H', async ({page}) => {
    await page.goto('/preview/mock?mode=server', {waitUntil: 'networkidle'});
    const toggleBtn = page.getByRole('button', {name: /Highlight text/i});
    await expect(toggleBtn).toBeVisible();
    await page.keyboard.press('Shift+H');
    await expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-word-index]').first()).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', {name: 'Clear highlights'})).toBeVisible();
  });
});

test.describe('Trend charts decorative SVG and native HTML controls (WCAG 2.2)', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`/preview/progress Trends tab has 0 nested-interactive / label-content-name-mismatch violations and accessible native controls (${theme})`, async ({page}) => {
      await page.setViewportSize({width: 1280, height: 900});
      await page.goto('/preview/progress', {waitUntil: 'load'});
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);

      await page.getByRole('tab', {name: 'Trends'}).click();
      await expect(page.locator('.ms2-trends')).toBeVisible();

      // 0 nested-interactive and 0 label-content-name-mismatch violations across the Trends panel.
      const axe = await new AxeBuilder({page}).include('.ms2-trends').analyze();
      const targetRules = axe.violations.filter(
        (v) => v.id === 'nested-interactive' || v.id === 'label-content-name-mismatch',
      );
      expect(targetRules).toEqual([]);
      expect(axe.violations).toEqual([]);

      // Neither chart SVG contains focusable or interactive descendants.
      const svgInteractiveCount = await page.locator('.ms2-trend__svg').evaluateAll((svgs) =>
        svgs.reduce(
          (acc, svg) =>
            acc + svg.querySelectorAll('a[href], button, input, [tabindex], [role="button"], [role="link"]').length,
          0,
        ),
      );
      expect(svgInteractiveCount).toBe(0);

      // AccuracyTrend keyboard & LiveRegion interaction: at most 3 tab stops (Previous, slider, Next).
      const accBar = page.locator('[data-trend-controls="accuracy"]');
      const accFocusableCount = await accBar.locator('button:not(:disabled), input:not(:disabled)').count();
      expect(accFocusableCount).toBeLessThanOrEqual(3);
      expect(accFocusableCount).toBeGreaterThanOrEqual(2);

      const initialReadout = (await page.locator('[data-trend-readout="accuracy"]').textContent())?.trim();
      await accBar.getByRole('button', {name: 'Previous day'}).click();
      const updatedReadout = (await page.locator('[data-trend-readout="accuracy"]').textContent())?.trim();
      expect(updatedReadout).not.toBe(initialReadout);
      await expect(page.locator('[data-live-region="polite"]')).toContainText(/7-day rolling accuracy/);

      // MockScoreTrend: stepping updates readout, review link, and live region; every review link name starts with visible text.
      const mockBar = page.locator('[data-trend-controls="mock"]');
      const primaryLink = mockBar.locator('[data-trend-review-link="primary"]');
      const initialHref = await primaryLink.getAttribute('href');
      await mockBar.getByRole('button', {name: 'Previous mock'}).click();
      const updatedHref = await primaryLink.getAttribute('href');
      expect(updatedHref).not.toBe(initialHref);
      await expect(page.locator('[data-live-region="polite"]')).toContainText(/marks\)\./);

      const mockLinks = page.locator('.ms2-trend--mocks a[href^="/mock/review/"]');
      const linkCount = await mockLinks.count();
      expect(linkCount).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < linkCount; i += 1) {
        const link = mockLinks.nth(i);
        const visibleText = ((await link.textContent()) ?? '').trim().replace(/\s+/g, ' ');
        const ariaLabel = await link.getAttribute('aria-label');
        if (ariaLabel) {
          expect(ariaLabel.startsWith(visibleText)).toBe(true);
        }
      }
    });

    test(`/kit trend charts pass axe-core with 0 nested-interactive and 0 label-content-name-mismatch (${theme})`, async ({page}) => {
      await page.setViewportSize({width: 1280, height: 900});
      await page.goto('/kit', {waitUntil: 'load'});
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);

      await expect(page.locator('.ms2-trend__svg').first()).toBeVisible();
      const axe = await new AxeBuilder({page}).include('#kit-charts').analyze();
      const targetRules = axe.violations.filter(
        (v) => v.id === 'nested-interactive' || v.id === 'label-content-name-mismatch',
      );
      expect(targetRules).toEqual([]);
    });
  }

  for (const viewport of [
    {name: 'mobile-390', width: 390, height: 844},
    {name: 'desktop-1280', width: 1280, height: 900},
  ]) {
    test(`/preview/progress Trends controls meet >= 24x24px target size and 0 overflow on ${viewport.name}`, async ({page}) => {
      await page.setViewportSize({width: viewport.width, height: viewport.height});
      await page.goto('/preview/progress', {waitUntil: 'load'});
      await page.getByRole('tab', {name: 'Trends'}).click();
      await expect(page.locator('.ms2-trends')).toBeVisible();

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);

      const controls = page.locator(
        '.ms2-trend__controls-stack button, .ms2-trend__controls-stack a, .ms2-trend__controls-stack input[type="range"]',
      );
      const count = await controls.count();
      expect(count).toBeGreaterThanOrEqual(6);
      for (let i = 0; i < count; i += 1) {
        const box = await controls.nth(i).boundingBox();
        expect(box, `Control ${i} should have a bounding box`).not.toBeNull();
        expect(box!.width).toBeGreaterThanOrEqual(24);
        expect(box!.height).toBeGreaterThanOrEqual(24);
      }
    });
  }
});
