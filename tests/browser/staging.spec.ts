import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
async function code(email: string) {
  const r = await fetch(
    "http://127.0.0.1:4181/?email=" + encodeURIComponent(email),
  );
  const d = (await r.json()) as { code: string | null };
  return d.code;
}
test("a student cannot see the private review queue", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Synthetic staging item")).toHaveCount(0);
  await page.getByLabel("Invited email").fill("student@fixture.invalid");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect.poll(() => code("student@fixture.invalid")).toMatch(/^\d{6}$/);
  await page
    .getByLabel("Email code")
    .fill((await code("student@fixture.invalid"))!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("#home-h1")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review desk" })).toHaveCount(
    0,
  );
  await expect(page.getByText("Synthetic staging item")).toHaveCount(0);
});
test("invited reviewer signs in, submits a checked decision and signs out", async ({
  page,
}) => {
  const response = await page.goto("/");
  expect(response?.headers()["cache-control"]).toMatch(/no-store/);
  await page.screenshot({
    path: "staging-test-results/staging-invite-mobile.png",
    fullPage: true,
  });
  expect(
    (await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id),
  ).toEqual([]);
  await page.getByLabel("Invited email").fill("reviewer@fixture.invalid");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect.poll(() => code("reviewer@fixture.invalid")).toMatch(/^\d{6}$/);
  const reviewerCode = (await code("reviewer@fixture.invalid"))!;
  await page
    .getByLabel("Email code")
    .fill(reviewerCode === "111111" ? "222222" : "111111");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("#token-error")).toContainText(
    "invalid or expired",
  );
  await expect(page.getByLabel("Email code")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator('[data-live-region="assertive"]')).toContainText(
    "invalid or expired",
  );
  await page.getByLabel("Email code").fill(reviewerCode);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Synthetic staging item" }),
  ).toBeVisible();
  const cookies = await page.context().cookies();
  expect(
    cookies.some((c) => c.name.endsWith("session_token") && c.httpOnly),
  ).toBeTruthy();
  await expect(
    page.getByRole("link", { name: "Example evidence" }),
  ).toHaveAttribute("href", "https://example.com/reference");
  await expect(page.getByRole("link", { name: "Invalid link" })).toHaveCount(0);
  await page.screenshot({
    path: "staging-test-results/staging-review-mobile.png",
    fullPage: true,
  });
  for (const x of await page.getByRole("checkbox").all()) await x.check();
  await page
    .getByLabel("Decision rationale")
    .fill("Verified the scenario in the local wire simulation.");
  await page.getByRole("button", { name: "Approve version" }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(
    "Approval recorded for this version",
  );
  await expect(
    page.getByRole("heading", { name: "You’re caught up" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "You’re caught up" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to Recall" }),
  ).toBeVisible();
});

test("an uninvited address receives no email or access", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Invited email").fill("uninvited@fixture.invalid");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect(page.locator("main .notice")).toContainText(
    "If this address is invited",
  );
  await expect(page.getByRole("status")).toContainText(
    "If this address is invited",
  );
  expect(await code("uninvited@fixture.invalid")).toBeNull();
  await page.getByLabel("Email code").fill("111111");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("#token-error")).toContainText(
    "invalid or expired",
  );
  await expect(page.getByLabel("Email code")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator('[data-live-region="assertive"]')).toContainText(
    "invalid or expired",
  );
});
test("a revoked invite cannot receive a new sign-in code", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Invited email").fill("revoked@fixture.invalid");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect(page.locator("main .notice")).toContainText(
    "If this address is invited",
  );
  await expect(page.getByRole("status")).toContainText(
    "If this address is invited",
  );
  expect(await code("revoked@fixture.invalid")).toBeNull();
});

test("only an invited verified medical lead sees read-only release readiness", async ({
  page,
}) => {
  let response = await page.goto("/readiness");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Release readiness" }),
  ).toHaveCount(0);
  await page.goto("/");
  const email = "lead@fixture.invalid";
  await page.getByLabel("Invited email").fill(email);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect.poll(() => code(email)).toMatch(/^\d{6}$/);
  await page.getByLabel("Email code").fill((await code(email))!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Release readiness" }).click();
  await expect(
    page.getByRole("heading", { name: "Release readiness" }),
  ).toBeVisible();
  await expect(page.getByText("Eligible for lead release")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /publish|approve/i }),
  ).toHaveCount(0);
  await expect(
    page.getByText(/0 notes and 1 question in the content queue/),
  ).toBeVisible();
  const a11y = await new AxeBuilder({ page }).analyze();
  expect(a11y.violations.map((v) => v.id)).toEqual([]);
  await page.screenshot({
    path: "staging-test-results/lead-readiness-mobile.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "Review queue" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to Recall" }),
  ).toBeVisible();
  response = await page.goto("/readiness");
  expect(response?.status()).toBe(404);
});
