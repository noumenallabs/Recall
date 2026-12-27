import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const catalog: { href: string } = JSON.parse(
  readFileSync(
    new URL("../../lib/concept-catalog-current.json", import.meta.url),
    "utf8",
  ),
);

// Runs against native PostgreSQL seeded by native-staging.mjs (RECALL_TEST_TRAPS=1):
// a fictional card + 3 questions under MED-wenckebach, released through the gate.
async function code(email: string) {
  const r = await fetch(
    "http://127.0.0.1:4181/?email=" + encodeURIComponent(email),
  );
  return ((await r.json()) as { code: string | null }).code;
}
async function signIn(page: Page, email: string) {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Sign in to Recall" }),
  ).toBeVisible();
  await page.getByLabel("Invited email").fill(email);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect.poll(() => code(email)).toMatch(/^\d{6}$/);
  await page.getByLabel("Email code").fill((await code(email))!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
// A page redrawn by a server refresh (after an answer or log save, say) has no title for a moment;
// scanning while that refresh commits reports a missing title the student never sees. Wait for the
// title, and if a concurrent refresh detaches <title> mid-scan, wait for it to return and rescan.
const axe = async (page: Page) => {
  let v: Awaited<ReturnType<AxeBuilder["analyze"]>>["violations"] = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(page).toHaveTitle(/\S/);
    v = (await new AxeBuilder({ page }).analyze()).violations;
    if (!v.some((x) => x.id === "document-title")) break;
    await page.waitForTimeout(100);
  }
  for (const x of v)
    console.log(
      "AXE",
      x.id,
      JSON.stringify(x.nodes.map((n) => [n.target, n.any[0]?.message])),
    );
  expect(v.map((x) => x.id)).toEqual([]);
};

test("student: log a GT, read the receipt, study a released card, keys stay on the server", async ({
  page,
}) => {
  const bodies: string[] = [];
  page.on("response", async (r) => {
    if (r.request().method() === "POST") {
      try {
        bodies.push(await r.text());
      } catch {}
    }
  });
  await signIn(page, "student@fixture.invalid");
  await expect(
    page.getByRole("heading", { name: "The bank, by subject", exact: true }),
  ).toBeVisible();
  const labels = await page.request.get(catalog.href);
  expect(labels.status()).toBe(200);
  expect(labels.headers()["cache-control"]).toBe(
    "public, max-age=31536000, immutable",
  );
  const released = await page.request.post("/api/released-concept-labels", {
    data: { q: "mobitz i" },
  });
  expect(released.status()).toBe(200);
  expect(released.headers()["cache-control"]).toContain("private, no-store");
  expect(await released.json()).toEqual({
    concepts: [
      {
        id: "MED-wenckebach",
        t: "Wenckebach (Mobitz I)",
        s: "Medicine",
        a: [],
      },
    ],
  });
  const hidden = await page.request.post("/api/released-concept-labels", {
    data: { q: "fixture unreviewed" },
  });
  expect(await hidden.json()).toEqual({ concepts: [] });
  await axe(page);

  // Log a GT with one trap found by typing a few letters.
  await page.getByRole("link", { name: "My tests" }).first().click();
  await page.getByRole("link", { name: "Log a miss" }).first().click();
  await page.getByRole("radio", { name: "Other" }).click();
  await page.getByLabel("Platform name").fill("Fixture platform");
  await page.getByLabel("Test name").fill("Fixture GT 1");
  await page.getByRole("button", { name: /Score/ }).click();
  await page.getByLabel("Questions answered (optional)").fill("100");
  await page.getByLabel("Flagged for review (optional)").fill("20");
  await page
    .getByRole("button", { name: "Next: mark the questions you missed" })
    .click();
  await page.getByLabel("Concept").fill("wenck");
  await page.getByRole("option", { name: /Wenckebach \(Mobitz I\)/ }).click();
  await expect(page.getByText(/1 trap/).first()).toBeVisible();
  await expect(page.getByText("Not saved.")).toHaveCount(0);
  await axe(page);
  await page.getByRole("button", { name: "Done" }).click();

  // Receipt: 1 of 80 unflagged answers was wrong = 1.3%.
  await expect(
    page.getByRole("heading", { name: /1 mistake logged/ }),
  ).toBeVisible();
  await expect(page.getByText(/1%\s*wrong when you didn’t flag/)).toBeVisible();
  await axe(page);
  await page.getByRole("link", { name: "Back to home" }).click();

  // Study: card first, then the question; grading happens on the server.
  await page.getByRole("link", { name: /Trap cards? to read/ }).click();
  await expect(
    page.getByText("Fixture core idea.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText("Clinician-reviewed", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "I’ve read it. Test me" }).click();
  await expect(page.getByText(/Fixture stem \d/)).toBeVisible();
  const html = await page.content();
  expect(html).not.toContain("answerIndex");
  expect(html).not.toContain("Fixture rationale");
  await page.getByRole("radio", { name: /Fixture option B/ }).click();
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(
    page.getByText("Fixture rationale: B is keyed.").first(),
  ).toBeVisible();
  await axe(page);

  // A sure-correct answer holds the concept back for 7 days, so the queue is clear.
  await page.getByRole("button", { name: "Next card" }).click();
  await expect(
    page.getByRole("heading", { name: "Clear. Nothing left for today." }),
  ).toBeVisible();

  // No server action response leaked a key before the answer was checked.
  const beforeCheck = bodies.filter(
    (b) => b.includes("Fixture stem") && !b.includes("rationale"),
  );
  for (const b of beforeCheck) expect(b).not.toContain("answerIndex");

  // Traps list defaults to Tests hub and switches to Open traps; settings can export data.
  await page.goto("/traps");
  await expect(
    page.getByRole("link", { name: "Start timed mock" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Open/ }).click();
  await expect(page.getByText("Wenckebach (Mobitz I)")).toBeVisible();
  await axe(page);
  const exp = await page.request.get("/settings/export");
  expect(exp.status()).toBe(200);
  expect(await exp.text()).toContain("MED-wenckebach");
});

test("reviewer is routed to the desk, not the student app", async ({
  page,
}) => {
  await signIn(page, "reviewer@fixture.invalid");
  await expect(
    page.getByRole("heading", { name: "Review desk" }),
  ).toBeVisible();
  expect(
    (
      await page.request.post("/api/released-concept-labels", {
        data: { q: "mobitz i" },
      })
    ).status(),
  ).toBe(403);
  const res = await page.goto("/traps");
  expect(new URL(page.url()).pathname).toBe("/review");
  await expect(
    page.getByRole("heading", { name: "Review desk" }),
  ).toBeVisible();
  expect(res?.status()).toBeLessThan(500);
});

test("signed-out visitors get no student data", async ({ page, request }) => {
  const exp = await request.get("/settings/export");
  expect(exp.status()).toBe(404);
  const names = await request.post("/api/released-concept-labels", {
    data: { q: "mobitz i" },
  });
  expect(names.status()).toBe(401);
  expect(names.headers()["cache-control"]).toContain("private, no-store");
  await page.goto("/study");
  await expect(
    page.getByRole("heading", { name: "Sign in to Recall" }),
  ).toBeVisible();
});
