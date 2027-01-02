import {test, expect, type Page} from '@playwright/test';

const PRINT_VIEWPORTS = [
  {name: 'A4', width: 794, height: 1123},
  {name: 'desktop', width: 1280, height: 800},
] as const;

const PRINT_AUDIT_ROUTES = [
  '/preview/progress',
  '/preview/mock-review',
  '/preview/traps',
  '/preview/mock-result',
] as const;

/**
 * Data-bearing interactive elements that intentionally remain visible on printed
 * study sheets because they carry core score, subject, schedule, or MCQ option data.
 */
const ALLOWED_DATA_CONTROL_SELECTORS = [
  '.ms2-subj-trigger',
  '.ms2-recall-trigger',
  '.ms2-pace-trigger',
  '.ms2-coach-subj-trigger',
  '.ms2-planner__day-cell',
  '.ms2-planner__subject-link',
  '.ui-option',
  '.mt2-row--link',
  '.q2-sources-dl a',
].join(', ');

type LeakedControl = {
  tag: string;
  className: string;
  text: string;
  ariaLabel: string;
};

async function findLeakedPrintControls(page: Page): Promise<LeakedControl[]> {
  return page.evaluate((allowedSelector) => {
    const controls = [
      ...document.querySelectorAll(
        'a, button, input, select, textarea, [role="button"], [role="tab"], [role="link"]',
      ),
    ];
    const leaked: LeakedControl[] = [];
    for (const el of controls) {
      if (el.matches(allowedSelector)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      leaked.push({
        tag: el.tagName.toLowerCase(),
        className: typeof el.className === 'string' ? el.className : '',
        text: (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 80),
        ariaLabel: el.getAttribute('aria-label') ?? '',
      });
    }
    return leaked;
  }, ALLOWED_DATA_CONTROL_SELECTORS);
}

test.describe('Print media chrome guard', () => {
  test.use({colorScheme: 'dark'});

  for (const vp of PRINT_VIEWPORTS) {
    test.describe(`${vp.name} (${vp.width}x${vp.height})`, () => {
      test.use({viewport: {width: vp.width, height: vp.height}});

      for (const route of PRINT_AUDIT_ROUTES) {
        test(`${route} hides all non-data interactive chrome and uses light paper in print`, async ({page}) => {
          await page.emulateMedia({media: 'print', colorScheme: 'dark'});
          await page.goto(route);
          await page.waitForLoadState('networkidle');

          const leaked = await findLeakedPrintControls(page);
          expect(
            leaked,
            `Unexpected visible interactive controls on ${route} at ${vp.width}x${vp.height} under print media`,
          ).toEqual([]);

          const paperColors = await page.evaluate(() => {
            const bodyStyle = getComputedStyle(document.body);
            return {
              backgroundColor: bodyStyle.backgroundColor,
              color: bodyStyle.color,
            };
          });
          expect(paperColors.backgroundColor).toBe('rgb(255, 255, 255)');
          expect(paperColors.color).toBe('rgb(21, 23, 28)');
        });
      }

      test(`/preview/mock-review hides desktop review rail, CTA helper, toolbars, and tag picker`, async ({page}) => {
        await page.emulateMedia({media: 'print', colorScheme: 'dark'});
        await page.goto('/preview/mock-review');
        await page.waitForLoadState('networkidle');

        await expect(page.locator('.mp-review-rail')).toBeHidden();
        await expect(page.locator('.mp-review-cta')).toBeHidden();
        await expect(page.locator('.mp-review-cta__helper')).toBeHidden();
        await expect(page.locator('.mp-review-filters')).toBeHidden();
        await expect(page.locator('.mp-review-mobile-bar')).toBeHidden();

        const stemToolbars = page.locator('.mp-stem-toolbar');
        const toolbarCount = await stemToolbars.count();
        expect(toolbarCount).toBeGreaterThan(0);
        for (let i = 0; i < toolbarCount; i++) {
          await expect(stemToolbars.nth(i)).toBeHidden();
        }

        const tagBars = page.locator('.mp-tag-bar');
        for (let i = 0; i < (await tagBars.count()); i++) {
          await expect(tagBars.nth(i)).toBeHidden();
        }

        // Core study content (stems, options, rationales, saved note text) stays visible.
        await expect(page.locator('.mp-review-card').first()).toBeVisible();
        await expect(page.locator('.mp-note-preview__text').first()).toBeVisible();
        await expect(page.locator('.mp-note-preview__edit').first()).toBeHidden();
      });

      test(`/preview/progress retains subject data rows while hiding chevrons, export, tabs, and jump links`, async ({page}) => {
        await page.emulateMedia({media: 'print', colorScheme: 'dark'});
        await page.goto('/preview/progress');
        await page.waitForLoadState('networkidle');

        await expect(page.locator('.ms2-export')).toBeHidden();
        await expect(page.locator('.ms2-links')).toBeHidden();
        await expect(page.locator('.ui-segmented').first()).toBeHidden();

        // Data-bearing subject rows stay visible, while their disclosure chevrons hide.
        const subjectRows = page.locator('.ms2-subj-trigger');
        const rowCount = await subjectRows.count();
        expect(rowCount).toBeGreaterThan(0);
        for (let i = 0; i < rowCount; i++) {
          await expect(subjectRows.nth(i)).toBeVisible();
        }

        const chevrons = page.locator('.ms2-drill-chev');
        const chevCount = await chevrons.count();
        expect(chevCount).toBeGreaterThan(0);
        for (let i = 0; i < chevCount; i++) {
          await expect(chevrons.nth(i)).toBeHidden();
        }
      });

      test(`/preview/traps retains test rows while hiding actions, tabs, and delete buttons`, async ({page}) => {
        await page.emulateMedia({media: 'print', colorScheme: 'dark'});
        await page.goto('/preview/traps');
        await page.waitForLoadState('networkidle');

        await expect(page.locator('.mt2-actions')).toBeHidden();
        await expect(page.locator('.ui-segmented')).toBeHidden();

        const deleteBtns = page.locator('.mt2-row-delete');
        const delCount = await deleteBtns.count();
        expect(delCount).toBeGreaterThan(0);
        for (let i = 0; i < delCount; i++) {
          await expect(deleteBtns.nth(i)).toBeHidden();
        }

        // Data-bearing mock and logged GT rows stay visible.
        const rows = page.locator('.mt2-row--link');
        expect(await rows.count()).toBeGreaterThan(0);
        await expect(rows.first()).toBeVisible();
      });
    });
  }
});
