import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("local synthetic learner reaches delayed results and can export and reset", async ({
  page,
  context,
  request,
}, info) => {
  await page.goto("/lab");
  await expect(
    page.getByRole("heading", { name: "Try the study loop" }),
  ).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    (
      await request.get("http://127.0.0.1:4191/lab", {
        headers: { "x-forwarded-host": "example.com" },
      })
    ).status(),
  ).toBe(404);
  await page.getByLabel("Exam profile").selectOption("ini-fixture");
  await page
    .getByText(
      "I understand this is fictional test data and not a student pilot.",
    )
    .click();
  await page.getByRole("button", { name: "Start local rehearsal" }).click();
  await expect(
    page.getByRole("heading", { name: "Diagnostic", exact: true }),
  ).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.getByRole("radio").first().check();
    await page.getByLabel("Confidence before grading").selectOption("guess");
    await page.getByRole("button", { name: "Submit answer" }).click();
    if (i < 5)
      await expect(page.locator(".lab-progress")).toContainText(
        `${i + 1} of 6`,
      );
  }
  await expect(
    page.getByRole("heading", { name: "Daily practice" }),
  ).toBeVisible();
  // Next streams metadata after a server-action re-render; scan once the document title is back.
  await expect(page).toHaveTitle(/\S/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(
    page.getByRole("button", { name: "Open day-30 assessment" }),
  ).toBeDisabled();
  await page.screenshot({
    path: `lab-test-results/lab-daily-${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Enable expansion fixtures" }).click();
  await page.getByLabel("Fixture concept").selectOption("ratios");
  await page.getByRole("button", { name: "Add to review" }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "added to today",
  );
  await page.getByRole("link", { name: "Practice" }).first().click();
  await expect(
    page.getByText("Practice variation 1:", { exact: false }),
  ).toBeVisible();
  await page.getByRole("radio").first().check();
  await page.getByLabel("Confidence before grading").selectOption("guess");
  await page.getByRole("button", { name: "Submit answer" }).click();
  await page.getByRole("button", { name: "Log test issue" }).click();
  await page.getByRole("button", { name: "Mark reviewed" }).click();
  await expect(page.getByText(/Fixture revision 2/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Fixture revision 2/)).toBeVisible();
  await page.getByRole("button", { name: "+30 days", exact: true }).click();
  await page.getByRole("button", { name: "Open day-30 assessment" }).click();
  await expect(
    page.getByRole("heading", { name: "Unseen assessment", exact: true }),
  ).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await expect(
      page.getByRole("heading", { name: "Unseen assessment complete" }),
    ).toHaveCount(0);
    await page.getByRole("radio").first().check();
    await page.getByRole("button", { name: "Submit answer" }).click();
    if (i < 5)
      await expect(page.locator(".lab-progress")).toContainText(
        `${i + 1} of 6`,
      );
  }
  await expect(
    page.getByRole("heading", { name: "Unseen assessment complete" }),
  ).toBeVisible();
  const response = await context.request.get("/lab/export");
  const data = await response.json();
  expect(data.results.system.total).toBe(3);
  expect(data.results.control.total).toBe(3);
  expect(data.clinicalApproved).toBe(false);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(info.project.name === "mobile" ? 390 : 1440);
  await page.screenshot({
    path: `lab-test-results/lab-results-${info.project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Reset local run" }).click();
  await expect(
    page.getByRole("heading", { name: "Try the study loop" }),
  ).toBeVisible();
  expect((await context.request.get("/lab/export")).status()).toBe(404);
});
