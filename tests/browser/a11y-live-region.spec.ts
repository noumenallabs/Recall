import {test, expect} from '@playwright/test';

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
    const subjectSelect = page.locator('.rd-bulk-field--select select').first();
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
});
