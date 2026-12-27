import { test, expect } from "@playwright/test";

const STUDENT_PREVIEW_ROUTES = [
  { name: "Home (/)", path: "/preview/today" },
  { name: "Questions (/bank)", path: "/preview/bank" },
  { name: "Mark sheet (/progress)", path: "/preview/progress" },
  { name: "Subject bank (/bank/[subject])", path: "/preview/bank-subject" },
  { name: "Traps (/traps)", path: "/preview/traps" },
  { name: "Study (/study)", path: "/preview/study" },
  { name: "Settings (/settings)", path: "/preview/settings" },
] as const;

test.describe("WCAG 2.2 SC 1.4.10 reflow at 320x640", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const route of STUDENT_PREVIEW_ROUTES) {
    test(`${route.name} has zero horizontal overflow at 320x640`, async ({
      page,
    }) => {
      await page.goto(route.path);
      await page.waitForLoadState("networkidle");

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        metrics.scrollWidth,
        `${route.name} (${route.path}) overflowed horizontally: scrollWidth=${metrics.scrollWidth} > clientWidth=${metrics.clientWidth}`,
      ).toBeLessThanOrEqual(metrics.clientWidth);
    });
  }

  test("Home bank header and examiner row stay visible and unclipped at 320px", async ({
    page,
  }) => {
    await page.goto("/preview/today");
    await page.waitForLoadState("networkidle");

    const bankHead = page.locator(".h2-bank__head");
    await expect(bankHead).toBeVisible();
    const bankHeadBox = await bankHead.boundingBox();
    expect(bankHeadBox).not.toBeNull();
    expect(bankHeadBox!.x + bankHeadBox!.width).toBeLessThanOrEqual(320.5);

    const examiner = page.locator(".h2-examiner");
    await expect(examiner).toBeVisible();
    const examinerBox = await examiner.boundingBox();
    expect(examinerBox).not.toBeNull();
    expect(examinerBox!.x + examinerBox!.width).toBeLessThanOrEqual(320.5);
    expect(examinerBox!.height).toBeGreaterThanOrEqual(44);

    const examinerHand = examiner.locator(".h2-examiner__hand");
    await expect(examinerHand).toBeVisible();
    const handOverflow = await examinerHand.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      whiteSpace: getComputedStyle(el).whiteSpace,
    }));
    expect(handOverflow.whiteSpace).toBe("normal");
    expect(handOverflow.scrollWidth).toBeLessThanOrEqual(
      handOverflow.clientWidth + 1,
    );

    const examinerAction = examiner.locator(".h2-link");
    await expect(examinerAction).toBeVisible();
    const actionBox = await examinerAction.boundingBox();
    expect(actionBox).not.toBeNull();
    expect(actionBox!.x + actionBox!.width).toBeLessThanOrEqual(320.5);
  });

  test("Questions tabs remain visible, clickable, >= 44px tall, and inside 320px", async ({
    page,
  }) => {
    await page.goto("/preview/bank");
    await page.waitForLoadState("networkidle");

    const tabs = page.locator(
      ".rd-bank-hub > .ui-segmented .ui-segmented__item",
    );
    await expect(tabs).toHaveCount(3);

    for (const tab of await tabs.all()) {
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320.5);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    await page.getByRole("tab", { name: /Contrast cards/ }).click();
    await expect(
      page.getByRole("tab", { name: /Contrast cards/ }),
    ).toHaveAttribute("aria-selected", "true");
  });

  test("Mark sheet subject rows reflow into two readable lines inside 320px", async ({
    page,
  }) => {
    await page.goto("/preview/progress");
    await page.waitForLoadState("networkidle");

    const rows = page.locator(".ms2-subj-row");
    const rowCount = await rows.count();
    expect(rowCount).toBeGreaterThan(0);

    for (const row of await rows.all()) {
      const nameBox = await row.locator(".ms2-subj-row__name").boundingBox();
      const dueBox = await row.locator(".ms2-subj-row__due").boundingBox();
      const fracBox = await row.locator(".ms2-subj-row__frac").boundingBox();
      const pctBox = await row.locator(".ms2-subj-row__pct").boundingBox();
      const barBox = await row.locator(".ms2-subj-row__bar").boundingBox();

      expect(nameBox).not.toBeNull();
      expect(dueBox).not.toBeNull();
      expect(fracBox).not.toBeNull();
      expect(pctBox).not.toBeNull();
      expect(barBox).not.toBeNull();

      // Line 1 (name & due) sits above Line 2 (frac, pct, bar).
      expect(nameBox!.y).toBeLessThan(fracBox!.y);
      expect(dueBox!.y).toBeLessThan(barBox!.y);

      // Every part fits cleanly inside the 320px viewport.
      for (const box of [nameBox!, dueBox!, fracBox!, pctBox!, barBox!]) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(320.5);
      }

      // Flexible progress bar spans meaningfully across the second line.
      expect(barBox!.width).toBeGreaterThan(80);
    }
  });

  test("Subject bank concept matrix fits 320px and preserves arrow-key navigation", async ({
    page,
  }) => {
    await page.goto("/preview/bank-subject");
    await page.waitForLoadState("networkidle");

    const matrix = page.locator(".concepts__matrix");
    await expect(matrix).toBeVisible();
    const matrixBox = await matrix.boundingBox();
    expect(matrixBox).not.toBeNull();
    expect(matrixBox!.x + matrixBox!.width).toBeLessThanOrEqual(320.5);

    const cells = matrix.locator(".concepts__cell");
    const cellCount = await cells.count();
    expect(cellCount).toBeGreaterThan(1);

    const cols = await matrix.evaluate(
      (el) =>
        getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean)
          .length,
    );
    expect(cols).toBeGreaterThan(0);

    await cells.nth(0).focus();
    await expect(cells.nth(0)).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(cells.nth(1)).toBeFocused();

    await page.keyboard.press("ArrowLeft");
    await expect(cells.nth(0)).toBeFocused();

    if (cellCount > cols) {
      await page.keyboard.press("ArrowDown");
      await expect(cells.nth(cols)).toBeFocused();

      await page.keyboard.press("ArrowUp");
      await expect(cells.nth(0)).toBeFocused();
    }
  });
});
