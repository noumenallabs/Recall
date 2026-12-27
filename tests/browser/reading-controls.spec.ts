import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("Settings theme and text size controls persist across reload without FOUC and pass axe", async ({
  page,
}) => {
  await page.goto("/preview/settings");

  const themeGroup = page.getByRole("radiogroup", { name: "Theme" });
  const sizeGroup = page.getByRole("radiogroup", { name: "Text size" });
  await expect(themeGroup).toBeVisible();
  await expect(sizeGroup).toBeVisible();

  await expect(
    themeGroup.getByRole("radio", { name: "System" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(sizeGroup.getByRole("radio", { name: "M" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // Switch to Dark theme and L text size.
  await themeGroup.getByRole("radio", { name: "Dark" }).click();
  await sizeGroup.getByRole("radio", { name: "L" }).click();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "l");

  const storage = await page.evaluate(() => ({
    theme: window.localStorage.getItem("recall.theme"),
    textSize: window.localStorage.getItem("recall.textSize"),
    cookie: document.cookie,
  }));
  expect(storage.theme).toBe("dark");
  expect(storage.textSize).toBe("l");
  expect(storage.cookie).toContain("recall_theme=dark");
  expect(storage.cookie).toContain("recall_text_size=l");

  // Verify SSR HTML already includes data-theme and data-text-size (no FOUC).
  const ssrHtml = await page.request
    .get("/preview/practice")
    .then((r) => r.text());
  expect(ssrHtml).toMatch(/<html[^>]*data-theme="dark"/);
  expect(ssrHtml).toMatch(/<html[^>]*data-text-size="l"/);

  // Verify accessibility in Dark theme on Settings.
  const report = await new AxeBuilder({ page }).analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);

  // Reload and verify persistence.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "l");
  await expect(
    page
      .getByRole("radiogroup", { name: "Theme" })
      .getByRole("radio", { name: "Dark" }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    page
      .getByRole("radiogroup", { name: "Text size" })
      .getByRole("radio", { name: "L" }),
  ).toHaveAttribute("aria-checked", "true");

  // Switching back to System removes data-theme so OS prefers-color-scheme applies.
  await page
    .getByRole("radiogroup", { name: "Theme" })
    .getByRole("radio", { name: "System" })
    .click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
});

test("Practice header reading controls scale .q2-stem across S/M/L, pause shortcuts while open, and dismiss on Escape", async ({
  page,
}) => {
  await page.goto("/preview/practice");

  const trigger = page.getByRole("button", { name: "Reading controls" });
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  // Trigger meets 44x44 touch target minimum.
  const triggerBox = await trigger.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(triggerBox!.width).toBeGreaterThanOrEqual(44);
  expect(triggerBox!.height).toBeGreaterThanOrEqual(44);

  const stem = page.locator(".q2-stem");
  await expect(stem).toBeVisible();
  const stemM = await stem.evaluate((el) =>
    parseFloat(getComputedStyle(el).fontSize),
  );

  // Open popover.
  await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const popover = page.getByRole("dialog", { name: "Reading controls" });
  await expect(popover).toBeVisible();

  // Single-key answer shortcuts must not fire while the popover is open.
  const firstOption = page.getByRole("radio", { name: /Fixture option one/ });
  await page.keyboard.press("1");
  await page.keyboard.press("a");
  await page.keyboard.press("s");
  await expect(firstOption).toHaveAttribute("aria-checked", "false");
  await expect(popover).toBeVisible();

  // Scale to S and measure computed font size.
  await popover.getByRole("radio", { name: "S", exact: true }).click();
  const stemS = await stem.evaluate((el) =>
    parseFloat(getComputedStyle(el).fontSize),
  );
  expect(stemS).toBeLessThan(stemM);
  expect(stemS / stemM).toBeCloseTo(0.9, 1);

  // Scale to L and switch to Dark theme.
  await popover.getByRole("radio", { name: "L", exact: true }).click();
  await popover.getByRole("radio", { name: "Dark", exact: true }).click();
  const stemL = await stem.evaluate((el) =>
    parseFloat(getComputedStyle(el).fontSize),
  );
  expect(stemL).toBeGreaterThan(stemM);
  expect(stemL / stemM).toBeCloseTo(1.15, 1);

  // Verify dark theme token applied to body background.
  const bg = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor,
  );
  expect(bg).toBe("rgb(17, 19, 24)");

  // Zero horizontal overflow at L text size.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // Accessibility check with popover open in dark mode.
  const report = await new AxeBuilder({ page }).analyze();
  expect(report.violations.map((v) => v.id)).toEqual([]);

  // Pressing Escape closes the popover, returns focus to trigger, and does not select an option.
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(trigger).toBeFocused();
  await expect(firstOption).toHaveAttribute("aria-checked", "false");

  // After closing the popover, single-key answer shortcuts work again.
  await page.keyboard.press("1");
  await expect(firstOption).toHaveAttribute("aria-checked", "true");
});

test(".student-stem scales smoothly across S/M/L text sizes", async ({
  page,
}) => {
  await page.goto("/preview/practice");
  const sizes = await page.evaluate(() => {
    const el = document.createElement("h2");
    el.className = "student-stem";
    el.textContent = "Sample clinical stem";
    document.body.appendChild(el);
    const read = (size: string) => {
      document.documentElement.setAttribute("data-text-size", size);
      return parseFloat(getComputedStyle(el).fontSize);
    };
    const res = { s: read("s"), m: read("m"), l: read("l") };
    el.remove();
    return res;
  });
  expect(sizes.s).toBeLessThan(sizes.m);
  expect(sizes.l).toBeGreaterThan(sizes.m);
  expect(sizes.s / sizes.m).toBeCloseTo(0.9, 1);
  expect(sizes.l / sizes.m).toBeCloseTo(1.15, 1);
});
