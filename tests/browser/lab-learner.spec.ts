import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("resumes diagnostic and gives a clear next action after grading", async ({
  page,
}, info) => {
  await page.goto("/lab");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Start local rehearsal" }).click();
  await expect(
    page.getByRole("progressbar", { name: "Diagnostic progress" }),
  ).toHaveAttribute("value", "0");
  for (let i = 0; i < 6; i++) {
    await page.getByRole("radio").first().check();
    await page.getByLabel("Confidence before grading").selectOption("guess");
    await page.getByRole("button", { name: "Submit answer" }).click();
    if (i < 5)
      await expect(page.getByRole("progressbar")).toHaveAttribute(
        "value",
        String(i + 1),
      );
    if (i === 0) {
      await page.reload();
      await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1");
      await expect(
        page.getByRole("heading", { name: "Switch states" }),
      ).toBeVisible();
    }
  }
  await expect(
    page
      .getByRole("list", { name: "Rehearsal stages" })
      .locator('[aria-current="step"]'),
  ).toContainText("Review");
  const next = page.getByRole("link", { name: "Start next review" });
  const practicePath = await next.getAttribute("href");
  await next.click();
  await expect(
    page.getByRole("link", { name: "Back to due review" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to due review" }).click();
  await next.click();
  await page.getByRole("radio").first().check();
  await page.getByLabel("Confidence before grading").selectOption("guess");
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    /Correct guess · Still in review|Not quite · Review scheduled/,
  );
  await expect(next).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBe(0);
  await page.screenshot({
    path: info.outputPath("feedback.png"),
    fullPage: true,
  });
  await page.goto(practicePath!);
  await expect(
    page.getByText("That exercise is no longer due.", { exact: false }),
  ).toBeVisible();
  await expect(next).toBeVisible();
});
