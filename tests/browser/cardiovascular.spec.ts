import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("authorized local reviewer can read all drafts, including sources and proposed options, without reviewing them", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText(/Pulmonary and systemic circuits/)).toHaveCount(
    0,
  );
  await page.getByLabel("Invited email").fill("reviewer@fixture.invalid");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  const code = async () => {
    const r = await fetch(
      "http://127.0.0.1:4181/?email=reviewer%40fixture.invalid",
    );
    return (await r.json()).code as string | null;
  };
  await expect.poll(code).toMatch(/^\d{6}$/);
  await page.getByLabel("Email code").fill((await code())!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review desk" }),
  ).toBeVisible();
  await expect(page.getByText("25 on this page")).toBeVisible();
  const picker = page.getByLabel("Item to review");
  const option = await picker
    .locator("option")
    .filter({ hasText: "Pulmonary and systemic circuits · question 1" })
    .getAttribute("value");
  expect(option).toBeTruthy();
  await picker.selectOption(option!);
  await expect(
    page.getByRole("heading", {
      name: "Pulmonary and systemic circuits · question 1",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /How blood flows through the heart/ }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "A tracer has just passed from lung capillaries into a pulmonary vein. Which chamber receives it next?",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Approve version" }),
  ).toBeEnabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: "cardiovascular-test-results/draft-review-mobile.png",
    fullPage: true,
  });
  const firstIds = await picker
    .locator("option")
    .evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value),
    );
  await page.getByRole("link", { name: "Next page" }).click();
  await expect(page.getByText("15 on this page")).toBeVisible();
  const nextIds = await picker
    .locator("option")
    .evaluateAll((options) =>
      options.map((o) => (o as HTMLOptionElement).value),
    );
  expect(new Set([...firstIds, ...nextIds]).size).toBe(40);
  await page.getByRole("link", { name: "Previous page" }).click();
  await expect(page.getByText("25 on this page")).toBeVisible();
  await page.getByLabel("Concept code").fill("CV01");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/unit=CV01/);
  await expect(page.getByText("4 on this page")).toBeVisible();
  await expect(picker.locator("option")).toHaveCount(4);
  await expect(page.getByLabel("Concept code")).toHaveValue("CV01");
  await page.screenshot({
    path: "cardiovascular-test-results/draft-concept-mobile.png",
    fullPage: true,
  });
  await page.getByLabel("Concept code").fill("CV50");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(
    page.getByRole("heading", { name: "No matching items" }),
  ).toBeVisible();
  await page.getByLabel("Concept code").fill("");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("25 on this page")).toBeVisible();
  await page.getByLabel("Risk tier").selectOption("C");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("2 on this page")).toBeVisible();
  await expect(picker.locator("option")).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Next page" })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: "cardiovascular-test-results/draft-tier-mobile.png",
    fullPage: true,
  });
});

test("private concept filter is usable across phone, tablet and desktop widths", async ({
  page,
}) => {
  await page.goto("/?unit=CV01");
  await expect(
    page.getByRole("heading", { name: "Sign in to Recall" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /pulmonary and systemic circuits/i }),
  ).toHaveCount(0);
  await page.getByLabel("Invited email").fill("lead@fixture.invalid");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  const code = async () => {
    const r = await fetch(
      "http://127.0.0.1:4181/?email=lead%40fixture.invalid",
    );
    return (await r.json()).code as string | null;
  };
  await expect.poll(code).toMatch(/^\d{6}$/);
  await page.getByLabel("Email code").fill((await code())!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review desk" }),
  ).toBeVisible();
  await page.goto("/?unit=CV01");
  await expect(page.getByText("4 on this page")).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await expect(page.getByLabel("Concept code")).toHaveValue("CV01");
    await expect(page.getByRole("button", { name: "Apply" })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /pulmonary and systemic circuits/i }),
    ).toBeVisible();
    const metrics = await page.evaluate(() => ({
      width: document.documentElement.clientWidth,
      total: document.documentElement.scrollWidth,
      boxes: [
        ...document.querySelectorAll(
          ".queue-controls select,.queue-controls input,.queue-controls button",
        ),
      ].map((e) => {
        const { left, right, width, height } = e.getBoundingClientRect();
        return { left, right, width, height };
      }),
    }));
    expect(metrics.total).toBe(metrics.width);
    expect(metrics.boxes).toHaveLength(3);
    for (const rect of metrics.boxes) {
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(width);
      expect(rect.height).toBeGreaterThanOrEqual(44);
    }
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({
      path: `cardiovascular-test-results/reviewer-filter-${width}.png`,
      fullPage: true,
    });
  }
});
