import {test, expect, type Page} from '@playwright/test';

async function activeTag(page: Page) {
  return page.evaluate(() => document.activeElement?.tagName ?? null);
}

test.describe('transition focus and modal Sheet panels', () => {
  test('QuizFlow: no initial focus steal, verdict focus, Sources Sheet trap & restore (Escape and Close), stem focus, and Summary h1 focus', async ({page}) => {
    await page.goto('/preview/practice');
    // Page load must not steal focus
    expect(await activeTag(page)).toBe('BODY');

    // Question 1: select option + confidence, check answer -> verdict receives focus
    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: 'Sure', exact: true}).click();
    await page.getByRole('button', {name: /Check answer/}).click();

    const verdict = page.locator('.student-reveal__verdict');
    await expect(verdict).toBeFocused();
    await expect(verdict).toBeInViewport();

    // Open Sources modal Sheet from sticky bar
    const sourcesBtn = page.getByRole('button', {name: 'Sources', exact: true});
    await expect(sourcesBtn).toHaveAttribute('aria-haspopup', 'dialog');
    await sourcesBtn.focus();
    await sourcesBtn.click();

    const sourcesDialog = page.getByRole('dialog', {name: 'Review and sources'});
    await expect(sourcesDialog).toBeVisible();
    const focusedInSheet = await page.evaluate(() => Boolean(document.activeElement?.closest('dialog')));
    expect(focusedInSheet).toBe(true);

    // Background shortcuts must NOT fire while Sheet is open
    await page.keyboard.press('1');
    await expect(page.locator('.student-stem')).toContainText('Fixture question 1');

    // Close Sheet via Escape -> focus returns to Sources trigger
    await page.keyboard.press('Escape');
    await expect(sourcesDialog).toBeHidden();
    await expect(sourcesBtn).toBeFocused();

    // Re-open and close via Close button -> focus returns to Sources trigger
    await sourcesBtn.click();
    await expect(sourcesDialog).toBeVisible();
    await sourcesDialog.getByRole('button', {name: 'Close'}).click();
    await expect(sourcesDialog).toBeHidden();
    await expect(sourcesBtn).toBeFocused();

    // Advance to Question 2 -> stem receives focus
    await page.getByRole('button', {name: /Next question/}).click();
    await expect(page.locator('.student-stem')).toContainText('Fixture question 2');
    await expect(page.locator('.student-stem')).toBeFocused();

    // Complete Question 2 and Question 3 -> Summary h1 receives focus
    for (const qNum of [2, 3]) {
      await page.getByRole('radio', {name: /Fixture option one/}).click();
      await page.getByRole('radio', {name: 'Sure', exact: true}).click();
      await page.getByRole('button', {name: /Check answer/}).click();
      await expect(page.locator('.student-reveal__verdict')).toBeFocused();
      await page.getByRole('button', {name: qNum < 3 ? /Next question/ : /See result/}).click();
    }

    const summaryHeading = page.locator('h1.student-h1');
    await expect(summaryHeading).toContainText('of 3 right.');
    await expect(summaryHeading).toBeFocused();
    expect(await activeTag(page)).toBe('H1');
  });

  test('StudyFlow: no initial focus steal, stem focus on test, verdict focus on check, heading focus on next/done', async ({page}) => {
    await page.goto('/preview/study');
    expect(await activeTag(page)).toBe('BODY');

    await page.getByRole('button', {name: 'I’ve read it. Test me'}).click();
    await expect(page.locator('.student-stem')).toBeFocused();

    await page.getByRole('radio', {name: /Fixture option one/}).click();
    await page.getByRole('radio', {name: 'Sure', exact: true}).click();
    await page.getByRole('button', {name: 'Check answer'}).click();
    await expect(page.locator('.student-reveal__verdict')).toBeFocused();

    await page.getByRole('button', {name: 'Next card'}).click();
    const heading = page.locator('h1.student-h1');
    await expect(heading).toBeFocused();
    expect(await activeTag(page)).toBe('H1');
  });

  test('HuntFlow: no initial focus steal, stem focus on asking, verdict focus, summary h1 focus, and pick h1 focus', async ({page}) => {
    await page.goto('/preview/hunt');
    expect(await activeTag(page)).toBe('BODY');

    await page.getByRole('button', {name: /Start 5 questions/}).click();
    await expect(page.locator('.student-stem')).toBeFocused();

    // Answer all questions in the preview round
    for (let step = 0; step < 5; step++) {
      await page.getByRole('radio', {name: /Fixture option/}).first().click();
      await page.getByRole('radio', {name: 'Sure', exact: true}).click();
      await page.getByRole('button', {name: 'Check answer'}).click();
      await expect(page.locator('.student-reveal__verdict')).toBeFocused();

      const seeResult = page.getByRole('button', {name: 'See result'});
      if (await seeResult.isVisible()) {
        await seeResult.click();
        break;
      }
      await page.getByRole('button', {name: 'Next question'}).click();
      await expect(page.locator('.student-stem')).toBeFocused();
    }

    const summaryHeading = page.locator('h1.student-h1');
    await expect(summaryHeading).toContainText('right.');
    await expect(summaryHeading).toBeFocused();

    await page.getByRole('button', {name: 'Practise again'}).click();
    const pickHeading = page.locator('h1.student-h1');
    await expect(pickHeading).toHaveText('Subject practice');
    await expect(pickHeading).toBeFocused();
  });

  test('MockExamFlow: h2 stem focus on start/nav/lock, confirmSubmit focus, cancel focus, results & reset h1 focus', async ({page}) => {
    await page.goto('/preview/mock');
    expect(await activeTag(page)).toBe('BODY');

    await page.getByRole('button', {name: /Start .* simulation/}).click();
    const stem = page.locator('h2[tabindex="-1"]');
    await expect(stem).toBeFocused();
    await expect(stem).toContainText('Fixture question 1');

    // Navigate via Next / Previous if multiple questions in section
    const nextBtn = page.getByRole('button', {name: 'Next', exact: true});
    if (await nextBtn.isEnabled()) {
      await nextBtn.click();
      await expect(stem).toBeFocused();
      await expect(stem).toContainText('Fixture question 2');
    }

    // Open confirmSubmit -> confirmation action receives focus
    const submitSectionBtn = page.getByRole('button', {name: /Submit Section|Finish mock/});
    await submitSectionBtn.click();
    const confirmBtn = page.getByRole('button', {name: /Yes, (lock & continue|finish mock)/});
    await expect(confirmBtn).toBeFocused();

    // Cancel confirmation -> focus returns to submit trigger (never drops to body)
    await page.getByRole('button', {name: 'Cancel'}).click();
    await expect(submitSectionBtn).toBeFocused();

    // Lock all sections until results
    for (let guard = 0; guard < 10; guard++) {
      const resultsHeading = page.getByRole('heading', {level: 1, name: /Simulation Results/});
      if (await resultsHeading.isVisible()) break;
      await page.getByRole('button', {name: /Submit Section|Finish mock/}).click();
      const confirm = page.getByRole('button', {name: /Yes, (lock & continue|finish mock)/});
      await expect(confirm).toBeFocused();
      await confirm.click();
      if (!(await resultsHeading.isVisible())) {
        await expect(stem).toBeFocused();
      }
    }

    const resultsHeading = page.getByRole('heading', {level: 1, name: /Simulation Results/});
    await expect(resultsHeading).toBeVisible();
    await expect(resultsHeading).toBeFocused();

    // Reset -> pre-start h1 receives focus
    await page.getByRole('button', {name: 'Run another simulation'}).click();
    const preStartHeading = page.getByRole('heading', {level: 1, name: 'Timed Mock Exam'});
    await expect(preStartHeading).toBeFocused();
  });
});
