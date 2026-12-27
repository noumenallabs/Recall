import { test, expect, type Page } from "@playwright/test";

// Runs against native PostgreSQL seeded by native-staging.mjs (RECALL_TEST_PAGING=1):
// 25 released Medicine questions under MED-paging-fixture.
async function code(email: string) {
  const r = await fetch(
    "http://127.0.0.1:4181/?email=" + encodeURIComponent(email),
  );
  return ((await r.json()) as { code: string | null }).code;
}

// Reuse session cookies across tests in this worker so multiple tests for the same user
// do not exceed lib/session.ts's durable OTP send budget (3 codes per 15-minute window).
const sessionCookies = new Map<
  string,
  Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>>
>();

async function signIn(page: Page, email: string) {
  const cached = sessionCookies.get(email);
  if (cached) {
    await page.context().addCookies(cached);
    return;
  }
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Sign in to Recall" }),
  ).toBeVisible();
  // Wait for a new code: an earlier test's code for the same address is still in the mailbox.
  const previous = await code(email);
  await page.getByLabel("Invited email").fill(email);
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect
    .poll(async () => {
      const c = await code(email);
      return c && c !== previous ? c : null;
    })
    .toMatch(/^\d{6}$/);
  await page.getByLabel("Email code").fill((await code(email))!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The bank, by subject", exact: true }),
  ).toBeVisible();
  sessionCookies.set(email, await page.context().cookies());
}

async function currentStem(page: Page): Promise<string> {
  const stem = page.locator(".q2-stem, .student-stem").first();
  await expect(stem).toBeVisible();
  return (await stem.innerText()).trim();
}

async function answerCurrentAndAdvance(page: Page, nextButtonPattern: RegExp) {
  await page.getByRole("radio", { name: /Paging option B/ }).click();
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await page.getByRole("button", { name: /Check answer/ }).click();
  await expect(
    page.getByText("Paging rationale: B is keyed.").first(),
  ).toBeVisible();
  await page.getByRole("button", { name: nextButtonPattern }).click();
}

test("/bank reuses server initialCounts on mount with zero bankSourceCountsAction POST calls", async ({
  page,
}) => {
  await signIn(page, "student@fixture.invalid");

  let bankPostCalls = 0;
  page.on("request", (req) => {
    if (
      req.method() === "POST" &&
      new URL(req.url()).pathname === "/bank" &&
      req.headers()["next-action"]
    ) {
      bankPostCalls++;
    }
  });

  await page.goto("/bank");
  await expect(
    page.getByRole("heading", { name: "Questions", exact: true }),
  ).toBeVisible();
  const summary = page.getByText("Build a custom set", { exact: true });
  await expect(summary).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(
    bankPostCalls,
    "initial /bank load should not fire bankSourceCountsAction",
  ).toBe(0);

  // Expanding SetBuilder shows server-rendered counts with no extra POST.
  await summary.click();
  await expect(
    page.getByRole("button", { name: "Start practice (25)" }),
  ).toBeEnabled();
  expect(bankPostCalls).toBe(0);

  // Changing difficulty triggers one POST and updates the CTA label.
  await page.getByRole("radio", { name: "Hard (<50%)" }).click();
  await expect.poll(() => bankPostCalls, { timeout: 10_000 }).toBe(1);
  await expect(
    page.getByRole("button", { name: "No questions match" }),
  ).toBeDisabled();

  // Returning to default difficulty uses cached initialCounts with no additional POST.
  await page.getByRole("radio", { name: "Any", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start practice (25)" }),
  ).toBeEnabled();
  expect(bankPostCalls).toBe(1);

  // Clearing all subjects disables the CTA with the empty-subjects label and no POST.
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pick at least one subject" }),
  ).toBeDisabled();
  expect(bankPostCalls).toBe(1);

  // Selecting all subjects restores cached default counts with no POST.
  await page.getByRole("button", { name: "Select all", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Start practice (25)" }),
  ).toBeEnabled();
  expect(bankPostCalls).toBe(1);

  // Toggling the sole subject off and back on also restores cached defaults with no POST.
  const medicineChip = page
    .getByRole("group", { name: "Subjects, weakest first" })
    .getByRole("button", { name: /Medicine/ });
  await medicineChip.click();
  await expect(
    page.getByRole("button", { name: "Pick at least one subject" }),
  ).toBeDisabled();
  await medicineChip.click();
  await expect(
    page.getByRole("button", { name: "Start practice (25)" }),
  ).toBeEnabled();
  expect(bankPostCalls).toBe(1);
});

test("pick size 10 on subject page, pass two checkpoints, and see no question twice", async ({
  page,
}) => {
  await signIn(page, "student@fixture.invalid");

  await page.goto("/bank/Medicine");
  await expect(
    page.getByRole("heading", { name: "Medicine", exact: true }),
  ).toBeVisible();

  // Pick checkpoint size 10 and start Random from all 25
  const size10 = page.getByRole("radio", { name: "10", exact: true });
  await size10.click();
  await expect(size10).toHaveAttribute("aria-checked", "true");

  await page.getByRole("link", { name: /Random from all 25/ }).click();
  await expect(page).toHaveURL(/\/bank\/practice\?.*size=10/);

  const seen = new Set<string>();

  // Stretch 1: Q1..Q10
  for (let i = 1; i <= 10; i++) {
    const stem = await currentStem(page);
    expect(seen.has(stem), `duplicate stem on Q${i}: ${stem}`).toBe(false);
    seen.add(stem);
    await answerCurrentAndAdvance(
      page,
      i === 10 ? /See checkpoint/ : /Next question/,
    );
  }

  // Checkpoint 1: covers only this 10-question stretch + run total line
  await expect(
    page.getByRole("heading", { name: "10 of 10 right." }),
  ).toBeVisible();
  await expect(
    page.getByText(/10 answered in this run · 15 left in Medicine/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Keep going" }).click();

  // Stretch 2: Q11..Q20
  for (let i = 11; i <= 20; i++) {
    const stem = await currentStem(page);
    expect(seen.has(stem), `duplicate stem on Q${i}: ${stem}`).toBe(false);
    seen.add(stem);
    await answerCurrentAndAdvance(
      page,
      i === 20 ? /See checkpoint/ : /Next question/,
    );
  }

  // Checkpoint 2: covers only stretch 2 (10) + run total (20)
  await expect(
    page.getByRole("heading", { name: "10 of 10 right." }),
  ).toBeVisible();
  await expect(
    page.getByText(/20 answered in this run · 5 left in Medicine/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Keep going" }).click();

  // Final stretch: Q21..Q25
  for (let i = 21; i <= 25; i++) {
    const stem = await currentStem(page);
    expect(seen.has(stem), `duplicate stem on Q${i}: ${stem}`).toBe(false);
    seen.add(stem);
    await answerCurrentAndAdvance(
      page,
      i === 25 ? /See result/ : /Next question/,
    );
  }

  expect(seen.size).toBe(25);
  await expect(
    page.getByRole("heading", { name: "5 of 5 right." }),
  ).toBeVisible();
  await expect(page.getByText(/25 answered in this run/)).toBeVisible();
});

test("reload mid-run after load-ahead resumes on the exact same question, not end of preloaded page", async ({
  page,
}) => {
  await signIn(page, "student@fixture.invalid");

  await page.goto("/bank/Medicine");
  await page.getByRole("link", { name: /Random from all 25/ }).click();

  // Track POST calls to observe background load-ahead fetching page 2 (items 11..20)
  let loadAheadResponses = 0;
  page.on("response", async (res) => {
    if (res.request().method() === "POST" && res.status() === 200) {
      try {
        const text = await res.text();
        if (
          text.includes("remainingFromPosition") &&
          text.includes("nextCursor")
        ) {
          loadAheadResponses++;
        }
      } catch {}
    }
  });

  // Answer Q1..Q7 to reach Q8 (index 7: 10 - 1 - 7 = 2 <= 3, triggering load-ahead of Q11..Q20)
  for (let i = 1; i <= 7; i++) {
    await answerCurrentAndAdvance(page, /Next question/);
  }

  // Wait for load-ahead to finish so page 2 is in memory while URL `at` stays at Q7
  await expect
    .poll(() => loadAheadResponses, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(1);

  const q8StemBeforeReload = await currentStem(page);
  const urlBeforeReload = page.url();
  expect(urlBeforeReload).toMatch(/[?&]run=[0-9a-f]{32}/);
  expect(urlBeforeReload).toMatch(/[?&]at=[0-9a-f]{32}\.[0-9a-f-]{36}/);

  // Reload the page: must resume at exact Q8 (not Q21 at the end of preloaded page 2)
  await page.reload();
  const q8StemAfterReload = await currentStem(page);
  expect(q8StemAfterReload).toBe(q8StemBeforeReload);
});

test("stop at a checkpoint shows only that stretch plus run total and returns to subject", async ({
  page,
}) => {
  await signIn(page, "student@fixture.invalid");

  await page.goto("/bank/Medicine");
  const size10 = page.getByRole("radio", { name: "10", exact: true });
  await size10.click();
  await page.getByRole("link", { name: /Random from all 25/ }).click();

  for (let i = 1; i <= 10; i++) {
    await answerCurrentAndAdvance(
      page,
      i === 10 ? /See checkpoint/ : /Next question/,
    );
  }

  await expect(
    page.getByRole("heading", { name: "10 of 10 right." }),
  ).toBeVisible();
  await expect(
    page.getByText(/10 answered in this run · 15 left in Medicine/),
  ).toBeVisible();

  await page.getByRole("link", { name: "Stop here" }).click();
  await expect(page).toHaveURL(/\/bank\/Medicine$/);
  await expect(
    page.getByRole("heading", { name: "Medicine", exact: true }),
  ).toBeVisible();
});
