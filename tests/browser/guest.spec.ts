import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { Pool } from "pg";

// A page redrawn by a server refresh (after an answer, say) has no title for a moment; scanning in
// that moment reports a missing title the student never sees. Wait for the title, then scan.
async function axeViolations(page: Page) {
  await expect(page).toHaveTitle(/\S/);
  const violations = (await new AxeBuilder({ page }).analyze()).violations;
  // Name the offending elements in the log, so an intermittent failure on CI says what it saw.
  for (const v of violations)
    for (const n of v.nodes)
      console.log(
        `axe ${v.id}: ${JSON.stringify(n.target)} ${n.html.slice(0, 200)}`,
      );
  return violations.map((v) => v.id);
}

// Guest mode (RECALL_GUEST_MODE=1): no sign-in. Seeded by native-staging.mjs (RECALL_TEST_TRAPS=1).
const startName = "Get started";
const owner = () =>
  new Pool({
    connectionString: "postgres://recall_owner@127.0.0.1:4183/postgres",
    max: 1,
  });
// No gates: Start lands on Home, where the baseline is an optional card.
async function startToBaseline(page: Page) {
  await page.getByRole("button", { name: startName }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.getByRole("heading", { name: "Your first paper is ready." }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Start today’s paper" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Take the baseline", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Baseline check" }),
  ).toBeVisible();
}

test("a visitor starts without an account, studies, and keeps progress across reloads", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "NEET-PG and INI-CET practice that remembers what you miss",
    }),
  ).toBeVisible();
  await expect(page.getByLabel("Invited email")).toHaveCount(0);
  // Start is the solid primary button, not the access page's outline style.
  const start = page.getByRole("button", { name: startName });
  expect(
    await start.evaluate((el) => getComputedStyle(el).backgroundColor),
  ).not.toBe("rgb(255, 255, 255)");
  expect(await axeViolations(page)).toEqual([]);
  await expect(page.getByText(/saved to a guest profile/i)).toBeVisible();
  // The maker's mark is a quiet footer line; Recall stays the product name.
  await expect(
    page.locator("footer").getByText(/made by Noumenal Labs/i),
  ).toBeVisible();
  await startToBaseline(page);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "The bank, by subject", exact: true }),
  ).toBeVisible();

  await page.getByRole("link", { name: "My tests" }).first().click();
  await page.getByRole("link", { name: "Log a miss" }).first().click();
  await page.getByRole("radio", { name: "Other" }).click();
  await page.getByLabel("Platform name").fill("Fixture platform");
  await page.getByLabel("Test name").fill("Guest GT 1");
  await page
    .getByRole("button", { name: "Next: mark the questions you missed" })
    .click();
  await page.getByLabel("Concept").fill("wenck");
  await page.getByRole("option", { name: /Wenckebach \(Mobitz I\)/ }).click();
  await expect(page.getByText(/1 trap/).first()).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByRole("heading", { name: /1 mistake logged/ }),
  ).toBeVisible();

  // Same browser, fresh load: the progress is still there.
  await page.goto("/traps");
  await expect(page.getByText("Guest GT 1")).toBeVisible();
  await page.getByRole("link", { name: /Open/ }).click();
  await expect(page.getByText("Wenckebach (Mobitz I)")).toBeVisible();
  await page.goto("/study");
  await expect(
    page.getByText("Fixture core idea.", { exact: false }),
  ).toBeVisible();
  expect(await page.content()).not.toContain("answerIndex");

  // Settings says progress is tied to this browser; leaving the guest profile asks first.
  await page.goto("/settings");
  await page.getByRole("button", { name: "About Recall" }).click();
  await expect(
    page
      .getByText(/browser/i)
      .filter({ hasText: /cookie|guest profile/i })
      .first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Leave this guest profile" }).click();
  await expect(page.getByText(/the only way back to it/i)).toBeVisible();
  await page.getByRole("button", { name: "Leave guest profile" }).click();
  await expect(
    page.getByRole("heading", {
      name: "NEET-PG and INI-CET practice that remembers what you miss",
    }),
  ).toBeVisible();
});

test("baseline check, then daily practice and progress; keys stay on the server", async ({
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
  await page.goto("/");
  await startToBaseline(page);
  // A second Start (double tap, back button) keeps this guest: it goes to Home, and the
  // baseline in progress is still there.
  const again = await page.request.post("/start", {
    headers: { "sec-fetch-site": "same-origin" },
    maxRedirects: 0,
  });
  expect(again.status()).toBe(303);
  expect(new URL(again.headers()["location"], page.url()).pathname).toBe("/");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Baseline check" }),
  ).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);

  // The fixture bank has 3 released questions, so the baseline has 3.
  await expect(page.locator(".q2-header__count")).toHaveText("1/3");
  expect(await page.content()).not.toContain("answerIndex");
  expect(await page.content()).not.toContain("Fixture rationale");
  // The first answer reaches the server and is saved, but its response is lost (a phone losing
  // signal). The app sends it again with the same request key and shows the saved result.
  let dropped = 0;
  await page.route(
    (url) => url.pathname === "/diagnostic",
    async (route) => {
      if (
        dropped === 0 &&
        route.request().method() === "POST" &&
        route.request().headers()["next-action"]
      ) {
        dropped++;
        await route.fetch();
        await route.abort("connectionreset");
      } else await route.fallback();
    },
  );
  for (const [i, option] of ["B", "A", "B"].entries()) {
    await expect(page.locator(".q2-header__count")).toHaveText(`${i + 1}/3`);
    // Question 2 by keyboard: a number key picks the option, Enter on the focused confidence checks.
    if (i === 1) await page.keyboard.press(String(option.charCodeAt(0) - 64));
    else
      await page
        .getByRole("radio", { name: new RegExp(`Fixture option ${option}`) })
        .click();
    await page
      .getByRole("radio", { name: i === 1 ? "Sure" : "Unsure", exact: true })
      .click();
    // Picking a confidence only selects it: nothing is graded until Check.
    await expect(page.locator(".student-reveal__verdict")).toHaveCount(0);
    if (i === 1) {
      // Arrow keys move between confidence choices without grading; Enter on the focused choice checks.
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowLeft");
      await expect(page.locator(".student-reveal__verdict")).toHaveCount(0);
      await page.keyboard.press("Enter");
    } else await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.locator(".student-reveal__verdict")).toContainText(
      option === "B" ? "Right." : "Sure, but wrong",
    );
    if (option !== "B")
      await expect(page.locator(".student-reveal__verdict")).toContainText(
        "−1 mark in NEET-PG",
      );
    // The revealed answer still belongs to this question: the counter must not run ahead.
    await expect(page.locator(".q2-header__count")).toHaveText(`${i + 1}/3`);
    if (i === 0) {
      expect(await axeViolations(page)).toEqual([]);
      await page
        .getByRole("button", { name: "More options", exact: true })
        .click();
      await page.getByRole("button", { name: "Report", exact: true }).click();
      await page.getByLabel("Issue category").selectOption("answer_key");
      await page.getByRole("button", { name: "Send report" }).click();
      await expect(
        page
          .getByRole("region", { name: "Report question issue" })
          .getByText("Report saved for this question version."),
      ).toBeVisible();
      await expect(page.getByRole("status")).toContainText(
        "Report saved for this question version.",
      );
      await page.getByRole("button", { name: "Close", exact: true }).click();
      const exported = await page.request.get("/settings/export");
      expect(exported.ok()).toBe(true);
      const { questionIssues } = await exported.json();
      expect(questionIssues).toMatchObject([
        {
          category: "answer_key",
          versionId: expect.stringMatching(/^[0-9a-f-]{36}$/i),
        },
      ]);
    }
    await page
      .getByRole("button", { name: i < 2 ? "Next question" : "See result" })
      .click();
    if (i === 0) await expect(page.locator(".student-stem")).toBeFocused();
  }
  await expect(
    page.getByRole("heading", { name: "Your starting line: 2 of 3 right." }),
  ).toBeVisible();
  expect(dropped).toBe(1);
  await page.unrouteAll();
  await expect(
    page.getByText(/traps?: you were sure but wrong on Wenckebach/),
  ).toBeVisible();
  for (const b of bodies.filter(
    (b) => b.includes("Fixture stem") && !b.includes("rationale"),
  ))
    expect(b).not.toContain("answerIndex");

  // Every released question has been answered once, so nothing is due today.
  await page.getByRole("link", { name: "Start today’s paper" }).click();
  await expect(
    page.getByRole("heading", { name: "Nothing to practise right now." }),
  ).toBeVisible();

  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "Mark sheet" })).toBeVisible();
  await expect(page.getByText("2/3")).toHaveCount(2);
  await expect(page.getByText(/opens at \d+ \w+ \d{4}, .* IST/)).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  // No invented exam date: the planner asks for one, and picking minutes does not save a date.
  const examDate = page.getByLabel("Exam date");
  const countdownRow = page.locator(".ms2-link-row", {
    hasText: "Exam countdown",
  });
  await expect(examDate).toHaveValue("");
  await expect(page.getByRole("img", { name: /^Exam runway/ })).toHaveCount(0);
  await page.getByRole("button", { name: "45 min", exact: true }).click();
  await expect(page.getByText("Plan saved across devices.")).toBeVisible();
  await page.reload();
  await expect(examDate).toHaveValue("");
  await expect(countdownRow).toContainText("Set a date");
  // A fill that lands before hydration is dropped by the controlled input, so retry until it sticks.
  const plannedDate = new Date(Date.now() + 90 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  await expect(async () => {
    await examDate.fill("");
    await examDate.fill(plannedDate);
    await expect(page.getByRole("img", { name: /^Exam runway/ })).toHaveCount(
      1,
      { timeout: 1000 },
    );
  }).toPass();
  await expect(page.getByText("Plan saved across devices.")).toBeVisible();
  await page.reload();
  await expect(countdownRow).toContainText(/\d+ days left/);
  await expect(
    page.getByRole("button", { name: "45 min", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "The bank, by subject" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Start with a 20-question baseline" }),
  ).toHaveCount(0);
  await page.goto("/recheck");
  await expect(page.getByText(/opens at .* IST/)).toBeVisible();

  // Questions: every released question by subject, with no cap or cool-down.
  await page.goto("/");
  await page
    .getByRole("link", { name: "Questions", exact: true })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Questions" })).toBeVisible();
  await expect(page.getByText("3 of 3 answered")).toBeVisible();
  await expect(page.getByText("1 to fix")).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole("link", { name: /3 of 3 answered/ }).click();
  await expect(page.getByRole("link", { name: /^New questions/ })).toHaveCount(
    0,
  );
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole("link", { name: "Fix my mistakes (1)" }).click();
  await expect(page.locator(".q2-header__count")).toHaveText("1/1");
  expect(await page.content()).not.toContain("answerIndex");
  await page.getByRole("radio", { name: /Fixture option B/ }).click();
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.locator(".student-reveal__verdict")).toContainText(
    "Sure and right.",
  );
  await page.getByRole("button", { name: "See result" }).click();
  await expect(
    page.getByRole("heading", { name: "1 of 1 right." }),
  ).toBeVisible();
  // The set cleared the last mistake: no dead-end "Next 20", but a way on.
  await expect(
    page.getByText("That clears the mistakes in Medicine."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /^Next \d+ question/ }),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: "Question 1: right, and sure" }),
  ).toHaveCount(1);
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole("link", { name: "Back to Medicine" }).click();
  // Concepts: the map's key filters the list, and search narrows it.
  await page.getByRole("button", { name: /^Done/ }).click();
  await expect(page.locator(".concept-row")).toHaveCount(1);
  await page.getByRole("button", { name: /^All/ }).click();
  await page.getByLabel("Find a concept").fill("nothing like this");
  await expect(
    page.getByText("No concepts match.", { exact: false }),
  ).toBeVisible();
  await page.getByLabel("Find a concept").fill("");
  await page.getByRole("link", { name: "Random from all 3" }).click();
  await expect(page.locator(".q2-header__count")).toHaveText("1/3");
  // Leave paper goes back to the subject, not Home.
  await expect(page.getByRole("link", { name: "Leave paper" })).toHaveAttribute(
    "href",
    "/bank/Medicine",
  );
  // After Check, the verdict is brought into view and takes focus.
  await page.getByRole("radio", { name: /Fixture option B/ }).click();
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.locator(".student-reveal__verdict")).toBeFocused();
  await expect(page.locator(".student-reveal__verdict")).toBeInViewport();
  // The Questions page shows subject rows and filter chips.
  await page.goto("/bank");
  await expect(page.getByRole("heading", { name: "Questions" })).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  // Desktop: the top bar stays one row with all five tabs.
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const path of ["/bank", "/settings", "/traps"]) {
    await page.goto(path);
    expect(
      (await page.locator("header").first().boundingBox())!.height,
    ).toBeLessThan(80);
  }
});

test("guests are students only; invited accounts cannot use the guest path", async ({
  browser,
}) => {
  const db = owner();
  try {
    const guests = (
      await db.query(
        `select m.role from recall_auth."user" u join gate.members m on m.user_id=u.id where u."isAnonymous"`,
      )
    ).rows;
    expect(guests.length).toBeGreaterThan(0);
    expect(new Set(guests.map((r) => r.role))).toEqual(new Set(["student"]));
    // The invited reviewer (not anonymous) calling join_as_guest keeps its role and is not turned into a student.
    const c = await db.connect();
    try {
      await c.query("begin");
      await c.query("set local role recall_web");
      await c.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: "10000000-0000-4000-8000-000000000001" }),
      ]);
      expect((await c.query("select traps.join_as_guest() r")).rows[0].r).toBe(
        "reviewer",
      );
      await c.query("rollback");
      // A signed-in user with no membership who is not anonymous is refused.
      await c.query("begin");
      await c.query("set local role recall_web");
      await c.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: "10000000-0000-4000-8000-0000000000ff" }),
      ]);
      await expect(
        c.query("select traps.join_as_guest()"),
      ).rejects.toMatchObject({ code: "42501" });
      await c.query("rollback");
    } finally {
      c.release();
    }
  } finally {
    await db.end();
  }
  // A fresh browser (no cookie) sees the start page, never someone else's data.
  const page = await (await browser.newContext()).newPage();
  await page.goto("/traps");
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(
    page.getByRole("heading", {
      name: "NEET-PG and INI-CET practice that remembers what you miss",
    }),
  ).toBeVisible();
});

test("Start works before scripts load (JavaScript off), and cross-site posts are refused", async ({
  browser,
  request,
}) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: startName }).click();
  expect(new URL(page.url()).pathname).toBe("/");
  expect(
    (await ctx.cookies()).some(
      (c) => c.name.endsWith("session_token") && c.httpOnly,
    ),
  ).toBeTruthy();
  await ctx.close();
  const forged = await request.post("/start", {
    headers: { origin: "https://evil.example" },
    maxRedirects: 0,
  });
  expect(forged.status()).toBe(403);
  const forgedFetch = await request.post("/start", {
    headers: { "sec-fetch-site": "cross-site", origin: "null" },
    maxRedirects: 0,
  });
  expect(forgedFetch.status()).toBe(403);
});

test("public landing preloads at most two fonts and does not ship the review desk", async ({
  page,
}) => {
  const response = await page.goto("/");
  expect(response).not.toBeNull();
  const fontPreloads = await page
    .locator('link[rel="preload"][as="font"]')
    .count();
  expect(fontPreloads).toBeLessThanOrEqual(2);
  const fontDownloads = await page.evaluate(async () => {
    await document.fonts.ready;
    return performance
      .getEntriesByType("resource")
      .filter(
        (r): r is PerformanceResourceTiming =>
          /\.woff2(?:$|\?)/.test(r.name) &&
          (r as PerformanceResourceTiming).transferSize > 0,
      )
      .map((r) => r.name);
  });
  expect(new Set(fontDownloads).size).toBe(fontDownloads.length);
  const scripts = await page
    .locator("script[src]")
    .evaluateAll((els) => els.map((el) => el.getAttribute("src")));
  expect(scripts.length).toBeGreaterThan(0);
  for (const src of new Set(
    scripts.filter((x): x is string => !!x && x.startsWith("/_next/static/")),
  )) {
    const asset = await page.request.get(src);
    expect(asset.ok()).toBe(true);
    expect(await asset.text()).not.toMatch(
      /Review desk|Review queue|Review readiness/,
    );
  }
});

test("native multiple selection uses accessible checkboxes and the exact-set grader", async ({
  page,
}) => {
  // Start the guest's baseline first: a baseline holds its questions out of practice until it is
  // finished, and this fixture question must not be one of them.
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await startToBaseline(page);
  await expect(page).toHaveURL(/\/diagnostic/);
  const db = owner();
  const actor = (i: number) => `10000000-0000-4000-8000-00000000000${i}`;
  const as = async (
    n: number,
    role: "recall_agent" | "recall_web" | "recall_lead",
    sql: string,
    args: unknown[] = [],
  ) => {
    const client = await db.connect();
    try {
      await client.query("begin");
      await client.query("set local role " + role);
      await client.query("select set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: actor(n) }),
      ]);
      const result = await client.query(sql, args);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  };
  const conceptId = "MED-browser-format-fixture";
  await as(3, "recall_agent", "select traps.upsert_concepts($1::jsonb)", [
    JSON.stringify([
      {
        conceptId,
        subject: "Medicine",
        title: "Fictional option exercise",
        aliases: [],
      },
    ]),
  ]);
  const stem = "In this fictional exercise, pick Alpha and Gamma.";
  const body = {
    title: "Fictional option exercise",
    conceptId,
    stem,
    formatVersion: 1,
    selectionKind: "multiple",
    options: ["Alpha", "Beta", "Gamma", "Delta"].map((text) => ({
      text,
      rationale: "Synthetic fixture rationale.",
    })),
    answerIndices: [0, 2],
    anchors: [],
  };
  try {
    const {
      rows: [{ id }],
    } = await as(
      3,
      "recall_agent",
      "select study_api.draft('question','C','normal',$1::jsonb) as id",
      [JSON.stringify(body)],
    );
    const {
      rows: [{ version }],
    } = await db.query(
      "select current_version_id as version from gate.items where id=$1",
      [id],
    );
    for (const i of [1, 4])
      await as(
        i,
        "recall_web",
        "select study_api.submit_review($1,'approve','Synthetic shape-only fixture',array[true,true,true],12)",
        [version],
      );
    await as(
      4,
      "recall_lead",
      "select study_api.attest_rights($1,'Synthetic test version text and rationale')",
      [version],
    );
    const roster = (
      await db.query("select version_id from traps.published")
    ).rows.map((r) => r.version_id);
    await as(4, "recall_lead", "select study_api.release($1::uuid[])", [
      [...roster, version],
    ]);
  } finally {
    await db.end();
  }

  await page.goto("/bank/practice?concept=" + conceptId + "&filter=all");
  await expect(
    page.getByRole("heading", { name: new RegExp(stem) }),
  ).toBeVisible();
  const choice = await page.getByRole("checkbox", { name: "Gamma" });
  await expect(choice).toHaveAttribute("aria-checked", "false");
  await choice.click();
  await expect(choice).toHaveAttribute("aria-checked", "true");
  await page.getByRole("checkbox", { name: "Alpha" }).click();
  await expect(page.getByRole("checkbox", { name: "Alpha" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByText("Synthetic fixture rationale.")).toHaveCount(0);
  expect(
    await page.locator("html").evaluate((e) => e.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.locator(".student-reveal__verdict")).toContainText(
    "Sure and right.",
  );
  await expect(page.getByRole("status")).toContainText(
    "Correct answers: A, C.",
  );
});

test("a tapped tab shows it is loading at once, even when the server is slow", async ({
  page,
}) => {
  await page.goto("/");
  await startToBaseline(page);
  await page.goto("/traps");
  const nav = page.getByRole("navigation", { name: "Primary" }).last();
  await expect(nav).toBeVisible();
  // Hold the next page's server render so the in-between state can be seen.
  let release: () => void = () => {};
  const held = new Promise<void>((r) => {
    release = r;
  });
  await page.route(
    (url) => url.pathname === "/progress",
    async (route) => {
      await held;
      await route.continue();
    },
  );
  await nav.getByRole("link", { name: "Mark sheet" }).click();
  await expect(
    nav.locator('.ui-nav__pending[data-pending="true"]'),
  ).toHaveCount(1);
  // The dim fades in over 120 ms, so wait for it rather than reading the first frame.
  await expect
    .poll(async () =>
      Number(
        await page
          .locator("main")
          .first()
          .evaluate((el) => getComputedStyle(el).opacity),
      ),
    )
    .toBeLessThan(1);
  release();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(
    nav.locator('.ui-nav__pending[data-pending="true"]'),
  ).toHaveCount(0);
});

test("tabs are preloaded, and a preloaded page never keeps counts from before an answer", async ({
  page,
}) => {
  await page.goto("/");
  await startToBaseline(page);
  await page.getByRole("link", { name: "Leave baseline" }).click();
  await expect(page.getByText(/^Baseline: 0 of \d+ answered\.$/)).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Primary" }).last();
  await nav.getByRole("link", { name: "Questions", exact: true }).click();
  await expect(page).toHaveURL(/\/bank$/);
  // Questions preloads Home (baseline at question 1) in the background once it is idle.
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            performance
              .getEntriesByType("resource")
              .filter(
                (e) =>
                  /\?_rsc=/.test(e.name) && new URL(e.name).pathname === "/",
              ).length,
        ),
      { timeout: 10_000 },
    )
    .toBeGreaterThan(0);
  // Home then opens with no request to the server.
  let homeRequests = 0;
  page.on("request", (r) => {
    if (
      new URL(r.url()).pathname === "/" &&
      r.headers()["rsc"] === "1" &&
      !r.headers()["next-router-prefetch"]
    )
      homeRequests++;
  });
  await nav.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByText(/^Baseline: 0 of \d+ answered\.$/)).toBeVisible();
  expect(homeRequests).toBe(0);
  // Answer one baseline question; the session page must not redraw, so the server cannot refresh Home.
  await page.getByRole("link", { name: "Resume baseline" }).click();
  // Other tests may add questions to the fixture bank, so the total is not fixed here.
  await expect(page.locator(".q2-header__count")).toHaveText(/^1\/\d+$/);
  // The first question may be single- or multiple-answer; any choice will do.
  await page
    .getByRole("radio", { name: /Fixture option/ })
    .or(page.getByRole("checkbox"))
    .first()
    .click();
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.locator(".student-reveal__verdict")).toBeVisible();
  // Back on Home, the preloaded copy (question 1) is replaced by fresh counts.
  await page.getByRole("link", { name: "Leave baseline" }).click();
  await expect(page.getByText(/^Baseline: 1 of \d+ answered\.$/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Resume baseline" }),
  ).toBeVisible();
});

test("unknown links get a Recall 404 with a way back, and pages carry their own titles", async ({
  page,
}) => {
  const missing = await page.goto("/no-such-page");
  expect(missing?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Page not found · Recall");
  await expect(
    page.getByRole("main").getByText("Noumenal Labs", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to Recall" }).click();
  await expect(page).toHaveURL(/\/$/);
  await startToBaseline(page);
  await expect(page).toHaveTitle("Baseline check · Recall");
  await page.goto("/progress");
  await expect(page).toHaveTitle("Mark sheet · Recall");
  await page.goto("/traps");
  await expect(page).toHaveTitle("My tests · Recall");
});

test("the link-preview image is a PNG", async ({ request }) => {
  const image = await request.get("/opengraph-image");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
});

test("the guide page plays the three-minute tour in a same-site frame", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await startToBaseline(page);
  await page.goto("/guide");
  await expect(
    page.getByRole("heading", { name: "How Recall works" }),
  ).toBeVisible();
  const frameEl = page.locator('iframe[title="Recall in three minutes"]');
  await frameEl.scrollIntoViewIfNeeded();
  // The player mounts inside the frame: framing is allowed for /help-tour and its script loads.
  const frame = page.frameLocator('iframe[title="Recall in three minutes"]');
  const play = frame.getByRole("button", { name: "Play video" });
  await expect(play).toBeVisible({ timeout: 20000 });
  // The scenes are pictures of Recall's screens: none of their controls reach the tab order or a
  // screen reader, and a click on them plays the tour instead of following a link in the frame.
  // (Playwright's role queries don't apply inert, so check focus directly.)
  const tourFrame = page.frames().find((f) => f.url().includes("/help-tour/"))!;
  const scene = await tourFrame.evaluate(() => {
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        'a[href], button, input, [role="radio"]',
      ),
    ].filter(
      (el) =>
        !el.closest('[aria-label="Play video"], [aria-label="Pause video"]') &&
        el.closest("[inert]"),
    );
    const focusable = controls.filter((el) => {
      el.focus();
      return document.activeElement === el;
    });
    const outside = [...document.querySelectorAll("main")].filter(
      (m) => !m.closest("[inert]"),
    ).length;
    return { controls: controls.length, focusable: focusable.length, outside };
  });
  expect(scene.controls).toBeGreaterThan(0);
  expect(scene.focusable).toBe(0);
  expect(scene.outside).toBe(0);
  await frameEl.click();
  await expect(
    frame.getByRole("button", { name: "Pause video" }),
  ).toBeVisible();
  expect(
    new URL(
      await frameEl.evaluate(
        (el) => (el as HTMLIFrameElement).contentWindow!.location.href,
      ),
    ).pathname,
  ).toBe("/help-tour/index.html");
  expect(await axeViolations(page)).toEqual([]);

  const tour = await request.get("/help-tour/index.html");
  expect(tour.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(tour.headers()["content-security-policy"]).toBe(
    "frame-ancestors 'self'",
  );
  const script = (await tour.text()).match(
    /src="\.\/(player\.[0-9a-f]{8}\.js)"/,
  )![1];
  const js = await request.head(`/help-tour/${script}`);
  expect(js.status()).toBe(200);
  expect(js.headers()["cache-control"]).toBe(
    "public, max-age=31536000, immutable",
  );
  // Everything else still refuses to be framed.
  expect((await request.get("/guide")).headers()["x-frame-options"]).toBe(
    "DENY",
  );
});

test("new guest sets exam target on the setup screen and sees it hydrated and persisted in CountdownPlanner", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: startName }).click();
  await expect(page).toHaveURL(/\/$/);
  // Setup is never a gate; it is opened on purpose (Settings links here).
  await page.goto("/onboarding");
  await page.getByRole("button", { name: /INI-CET/ }).click();
  const future = new Date();
  future.setUTCDate(future.getUTCDate() + 45);
  const examDate = future.toISOString().slice(0, 10);
  await page.getByLabel("Exam date").fill(examDate);
  await page.getByText("90 min").click();
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/progress");
  await expect(page.getByLabel("Exam date")).toHaveValue(examDate);
  await expect(
    page.getByRole("button", { name: "90 min", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("link", { name: /Exam countdown/ }),
  ).toContainText(/days left/);

  // Edit daily minutes in CountdownPlanner and reload to verify server persistence.
  await page.getByRole("button", { name: "45 min", exact: true }).click();
  await expect(page.getByText("Plan saved across devices.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Exam date")).toHaveValue(examDate);
  await expect(
    page.getByRole("button", { name: "45 min", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("HomeTour traps keyboard focus, marks background landmarks inert, and restores focus on Escape and Done", async ({
  page,
}) => {
  await page.goto("/");
  await startToBaseline(page);
  await page.goto("/");
  await expect(page.locator("#home-h1")).toBeVisible();

  // Open the tour from the offer banner (which unmounts its trigger button on start).
  const showMe = page.getByRole("button", { name: "Show me" });
  await expect(showMe).toBeVisible();
  await showMe.click();

  const dialog = page.locator('.tour__card[role="dialog"][aria-modal="true"]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeFocused();

  // Background landmarks are inert and aria-hidden while touring; .tour is a direct child of body.
  const whileTouring = await page.evaluate(() => {
    const tour = document.querySelector(".tour");
    const main = document.querySelector("body > main.student-main");
    const header = document.querySelector("body > header");
    const nav = document.querySelector("body > nav");
    return {
      tourParentIsBody: tour?.parentElement === document.body,
      mainInert: main?.hasAttribute("inert") ?? false,
      mainAriaHidden: main?.getAttribute("aria-hidden") ?? null,
      headerInert: header?.hasAttribute("inert") ?? false,
      headerAriaHidden: header?.getAttribute("aria-hidden") ?? null,
      navInert: nav?.hasAttribute("inert") ?? false,
      navAriaHidden: nav?.getAttribute("aria-hidden") ?? null,
    };
  });
  expect(whileTouring).toEqual({
    tourParentIsBody: true,
    mainInert: true,
    mainAriaHidden: "true",
    headerInert: true,
    headerAriaHidden: "true",
    navInert: true,
    navAriaHidden: "true",
  });

  // Tab and Shift+Tab stay confined and cycle inside .tour__card.
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Skip tour" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Next" })).toBeFocused();
  // Wrapping forward from last button returns to first button inside the dialog.
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Skip tour" })).toBeFocused();
  // Wrapping backward from first button jumps to last button inside the dialog.
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "Next" })).toBeFocused();

  // Advance to step 2 and verify focus moves to the dialog and traps all three buttons.
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(dialog).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(
    dialog.getByRole("button", { name: /^(Next|Done)$/ }),
  ).toBeFocused();

  // Pressing Escape closes the tour, clears inert/aria-hidden on landmarks, and restores focus to #home-h1.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  const afterEscape = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    const main = document.querySelector("main.student-main");
    const header = document.querySelector("header");
    const nav = document.querySelector("nav");
    const svgDefs = document.querySelector("body > svg");
    return {
      activeId: active?.id ?? "",
      activeTag: active?.tagName ?? "",
      mainInert: main?.hasAttribute("inert") ?? false,
      mainAriaHidden: main?.getAttribute("aria-hidden") ?? null,
      headerInert: header?.hasAttribute("inert") ?? false,
      headerAriaHidden: header?.getAttribute("aria-hidden") ?? null,
      navInert: nav?.hasAttribute("inert") ?? false,
      navAriaHidden: nav?.getAttribute("aria-hidden") ?? null,
      svgDefsInert: svgDefs?.hasAttribute("inert") ?? false,
      svgDefsAriaHidden: svgDefs?.getAttribute("aria-hidden") ?? null,
    };
  });
  expect(afterEscape.activeTag).not.toBe("BODY");
  expect(
    afterEscape.activeId === "home-h1" || afterEscape.activeTag === "MAIN",
  ).toBe(true);
  expect(afterEscape.mainInert).toBe(false);
  expect(afterEscape.mainAriaHidden).toBeNull();
  expect(afterEscape.headerInert).toBe(false);
  expect(afterEscape.headerAriaHidden).toBeNull();
  expect(afterEscape.navInert).toBe(false);
  expect(afterEscape.navAriaHidden).toBeNull();
  expect(afterEscape.svgDefsInert).toBe(false);
  expect(afterEscape.svgDefsAriaHidden).toBe("true");

  // Re-opening via /?tour=1 and completing via Done also restores focus and clears inert background.
  await page.goto("/?tour=1");
  await expect(dialog).toBeVisible();
  for (let step = 0; step < 5; step++) {
    const done = dialog.getByRole("button", { name: "Done" });
    if ((await done.count()) > 0) {
      await done.click();
      break;
    }
    await dialog.getByRole("button", { name: "Next" }).click();
  }
  await expect(dialog).toHaveCount(0);
  const afterDone = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    const main = document.querySelector("main.student-main");
    return {
      activeId: active?.id ?? "",
      activeTag: active?.tagName ?? "",
      mainInert: main?.hasAttribute("inert") ?? false,
      mainAriaHidden: main?.getAttribute("aria-hidden") ?? null,
    };
  });
  expect(afterDone.activeTag).not.toBe("BODY");
  expect(
    afterDone.activeId === "home-h1" || afterDone.activeTag === "MAIN",
  ).toBe(true);
  expect(afterDone.mainInert).toBe(false);
  expect(afterDone.mainAriaHidden).toBeNull();
});

test("landing TrapUnderline aligns with Recall and selected mock cards do not use solid --accent", async ({
  page,
}) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const word = page.locator(".land-word");
    const underline = page.locator(".land-bar svg");
    const pitch = page.locator(".land-pitch");
    const [wordBox, underlineBox, pitchBox] = await Promise.all([
      word.boundingBox(),
      underline.boundingBox(),
      pitch.boundingBox(),
    ]);
    expect(wordBox).not.toBeNull();
    expect(underlineBox).not.toBeNull();
    expect(pitchBox).not.toBeNull();
    // TrapUnderline sits directly beneath "Recall" and shares the container left edge with .land-hero.
    expect(Math.abs(underlineBox!.x - wordBox!.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(wordBox!.x - pitchBox!.x)).toBeLessThanOrEqual(2);
    expect(underlineBox!.y).toBeGreaterThanOrEqual(
      wordBox!.y + wordBox!.height - 2,
    );
    expect(
      underlineBox!.y - (wordBox!.y + wordBox!.height),
    ).toBeLessThanOrEqual(8);
  }

  // Start a guest session and check that selected mock profile cards use tinted selection, not solid --accent.
  await page.setViewportSize({ width: 1280, height: 800 });
  await startToBaseline(page);
  await page.goto("/mock");
  const selectedCard = page
    .getByRole("radiogroup", { name: "Exam profile" })
    .getByRole("radio", { checked: true });
  const startMockBtn = page.getByRole("button", { name: /Start timed mock/i });
  await expect(selectedCard).toBeVisible();
  await expect(startMockBtn).toBeVisible();
  const [selectedBg, primaryBg] = await Promise.all([
    selectedCard.evaluate((el) => getComputedStyle(el).backgroundColor),
    startMockBtn.evaluate((el) => getComputedStyle(el).backgroundColor),
  ]);
  expect(selectedBg).not.toBe(primaryBg);
  expect(selectedBg).not.toBe("rgb(35, 64, 200)");
});

// The offline/sync banner renders outside <main>; it must be its own labelled landmark or axe reports
// "region" whenever it shows (offline, or answers still waiting to sync).
test("offline banner is a labelled landmark", async ({ page, context }) => {
  await page.goto("/");
  await startToBaseline(page);
  await context.setOffline(true);
  const banner = page.getByRole("region", { name: "Offline and sync status" });
  await expect(banner).toBeVisible();
  const violations = (await new AxeBuilder({ page }).analyze()).violations.map(
    (v) => v.id,
  );
  await context.setOffline(false);
  expect(violations).toEqual([]);
});

test("reconnect sync announces via polite live region, keeps region landmark, and toggles aria-controls silently", async ({
  page,
}) => {
  await page.goto("/");
  await startToBaseline(page);

  // Force the first Check answer submission to fail at the network layer so the answer is queued locally.
  let failNext = true;
  await page.route(
    (url) => url.pathname === "/diagnostic",
    async (route) => {
      if (
        failNext &&
        route.request().method() === "POST" &&
        route.request().headers()["next-action"]
      ) {
        await route.abort("connectionreset");
        return;
      }
      await route.fallback();
    },
  );

  // The order is per student, and an earlier test releases a select-all question, so answer whichever comes first correctly.
  await expect(
    page
      .getByRole("radio", { name: /Fixture option B/ })
      .or(page.getByRole("checkbox", { name: "Alpha" })),
  ).toBeVisible();
  if (await page.getByRole("checkbox", { name: "Alpha" }).isVisible()) {
    await page.getByRole("checkbox", { name: "Alpha" }).click();
    await page.getByRole("checkbox", { name: "Gamma" }).click();
  } else await page.getByRole("radio", { name: /Fixture option B/ }).click();
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await page.getByRole("button", { name: "Check answer" }).click();

  const saveNowBtn = page.getByRole("button", { name: /Save 1 answer now/ });
  await expect(saveNowBtn).toBeVisible();

  // Restore connectivity and flush the queued answer.
  failNext = false;
  await page.unrouteAll();
  await saveNowBtn.click();

  const summaryRegion = page.getByRole("region", {
    name: "Reconnect sync summary",
  });
  await expect(summaryRegion).toBeVisible();
  await expect(summaryRegion).not.toHaveAttribute("role", "status");
  await expect(summaryRegion).not.toHaveAttribute("aria-live", /.*/);

  const politeRegion = page.locator('[data-live-region="polite"]');
  await expect(politeRegion).toHaveText(
    "Synced 1 queued answer: 1 right, 0 wrong.",
  );

  const toggleBtn = summaryRegion.getByRole("button", {
    name: "Review synced items",
  });
  await expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
  const controlsId = await toggleBtn.getAttribute("aria-controls");
  expect(controlsId).toBeTruthy();

  // Observe the polite live region while toggling details; disclosure changes must not re-announce.
  await page.evaluate(() => {
    const node = document.querySelector('[data-live-region="polite"]');
    (window as unknown as { __politeMutations: number }).__politeMutations = 0;
    if (!node) return;
    const observer = new MutationObserver(() => {
      (window as unknown as { __politeMutations: number }).__politeMutations +=
        1;
    });
    observer.observe(node, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    (
      window as unknown as { __politeObserver?: MutationObserver }
    ).__politeObserver = observer;
  });

  await toggleBtn.click();
  const hideBtn = summaryRegion.getByRole("button", { name: "Hide details" });
  await expect(hideBtn).toHaveAttribute("aria-expanded", "true");
  const list = summaryRegion.locator("ul.mp-sync-summary__list");
  await expect(list).toBeVisible();
  await expect(list).toHaveAttribute("id", controlsId!);
  expect(await axeViolations(page)).toEqual([]);

  await hideBtn.click();
  await expect(
    summaryRegion.getByRole("button", { name: "Review synced items" }),
  ).toHaveAttribute("aria-expanded", "false");
  await expect(list).toHaveCount(0);

  const mutations = await page.evaluate(() => {
    const w = window as unknown as {
      __politeMutations: number;
      __politeObserver?: MutationObserver;
    };
    w.__politeObserver?.disconnect();
    return w.__politeMutations;
  });
  expect(mutations).toBe(0);
});

const stemText = (page: Page) =>
  page
    .locator("main h2")
    .filter({ hasText: /fictional/ })
    .first()
    .innerText();
// Choose the first option, whichever kind of question the guest's order puts first.
async function chooseFirst(page: Page) {
  const option = page
    .getByRole("radio", { name: /Fixture option A/ })
    .or(page.getByRole("checkbox", { name: "Alpha" }));
  await expect(option).toBeVisible();
  await option.click();
  return option;
}

test("Today’s paper reopens with no network, and an answer saved there is not asked again", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: startName }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/practice");
  await expect(
    page.getByRole("button", { name: "Choose an answer" }),
  ).toBeVisible();
  // The student never opens /offline-practice; the service worker must have stored it, with its scripts.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const pack = await indexedDB.databases();
        return (
          Boolean(navigator.serviceWorker.controller) &&
          Boolean(await caches.match("/offline-practice")) &&
          pack.length > 0
        );
      }),
    )
    .toBe(true);

  await context.setOffline(true);
  await page.goto("/practice");
  await expect(page.getByText("Something went wrong")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Choose an answer" }),
  ).toBeVisible();
  const count = page.locator(".q2-header__count");
  await expect(count).toHaveText(/^1\//);
  await chooseFirst(page);
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  const answered = await stemText(page);
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText(/Saved on this device/)).toBeVisible();

  // Let the page load before the answer reaches the server: the set it is given still holds that question.
  let hold = true;
  await page.route("**/*", (route) =>
    hold && route.request().method() === "POST"
      ? route.abort()
      : route.fallback(),
  );
  await context.setOffline(false);
  await page.goto("/practice");
  await expect(count).toHaveText(/^1\//);
  expect(await stemText(page)).toBe(answered);
  hold = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    page.getByRole("region", { name: "Reconnect sync summary" }),
  ).toBeVisible();
  await expect(count).toHaveText(/^2\//);
  expect(await stemText(page)).not.toBe(answered);
});

test("an unchecked choice survives a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: startName }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/practice");
  const option = await chooseFirst(page);
  await page.getByRole("radio", { name: "Unsure", exact: true }).click();
  await page.reload();
  await expect(option).toBeChecked();
  await expect(
    page.getByRole("radio", { name: "Unsure", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("button", { name: "Check answer" }),
  ).toBeEnabled();
  // The three review dates fit inside their buttons on a phone.
  const spill = await page
    .locator(".q2-confidence__option")
    .evaluateAll((els) => els.map((e) => e.scrollHeight - e.clientHeight));
  expect(Math.max(...spill)).toBeLessThanOrEqual(0);
});

test("Home points back to an open mock, and submitting one says what is left", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: startName }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(/timed test in progress/)).toHaveCount(0);
  await page.goto("/mock");
  await page.getByRole("button", { name: "Start timed mock" }).click();
  await expect(page.getByRole("button", { name: "Submit mock" })).toBeVisible();
  await page.goto("/");
  await expect(
    page.getByText(
      "You have a timed test in progress. Its clock is still running.",
    ),
  ).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
  await page.getByRole("link", { name: "Resume test" }).click();
  await page.getByRole("button", { name: "Submit mock" }).click();
  await expect(
    page.getByText(
      /^Submit the whole paper now\? .*(\d+) of \1 questions (is|are) unanswered\. \d+ not visited\. \d+ sections? ha(sn|ven)’t been opened\.$/,
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Yes, grade my paper" }).click();
  await expect(
    page.getByRole("heading", { name: "Where the marks went" }),
  ).toBeVisible();
  // Submitting also refreshes the page behind the result; scan once that redraw is done.
  await page.waitForLoadState("networkidle");
  expect(await axeViolations(page)).toEqual([]);
});

for (const [name, dayOffset] of [
  ["today", 0],
  ["another study day", 1],
] as const)
  test(`an answer synced ${name} before Today’s paper starts is ${dayOffset ? "still asked when due" : "not asked again"}`, async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: startName }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/practice");
    await chooseFirst(page);
    await page.getByRole("radio", { name: "Sure", exact: true }).click();
    const answered = await stemText(page);
    await context.setOffline(true);
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.getByText(/Saved on this device/)).toBeVisible();
    // Hold back the real sync so only the stand-in below settles the answer.
    await page.route("**/*", (route) =>
      route.request().method() === "POST" ? route.abort() : route.fallback(),
    );
    // Stand in for an app-wide sync that settles the answer just before the practice screen starts:
    // the queue is already empty and the receipt is newer than the page request.
    await page.addInitScript((offset) => {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith("recall.offlineQueue.v1")) continue;
        const entries = JSON.parse(localStorage.getItem(key) ?? "[]") as {
          idempotencyKey: string;
          payload: { itemId: string };
        }[];
        if (entries.length === 0) continue;
        const now = Date.now() + offset * 86_400_000;
        const syncedResults = entries.map((e) => ({
          idempotencyKey: e.idempotencyKey,
          itemId: e.payload.itemId,
          title: "Question",
          correct: true,
          confidence: "sure",
          dueOn: null,
          syncedAt: now,
        }));
        localStorage.setItem(
          key.replace("offlineQueue", "offlineSyncReceipt"),
          JSON.stringify({ syncedResults, versionChanged: [], updatedAt: now }),
        );
        localStorage.removeItem(key);
      }
    }, dayOffset);
    await context.setOffline(false);
    await page.goto("/practice");
    if (dayOffset) {
      await expect(
        page.getByRole("button", { name: "Choose an answer" }),
      ).toBeVisible();
      await expect(page.locator(".q2-header__count")).toHaveText(/^1\//);
      expect(await stemText(page)).toBe(answered);
      return;
    }
    await expect(page.locator(".q2-header__count")).toHaveText(/^2\//);
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
    expect(await stemText(page)).not.toBe(answered);
  });

test("a question opened on purpose stays open while its offline answer syncs", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: startName }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/practice");
  await chooseFirst(page);
  await page.getByRole("radio", { name: "Sure", exact: true }).click();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText(/Saved on this device/)).toBeVisible();
  const itemId = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith("recall.offlineQueue.v1"),
    );
    return (
      JSON.parse(localStorage.getItem(key!)!) as {
        payload: { itemId: string };
      }[]
    )[0].payload.itemId;
  });
  // Sync only once the new page is up, so the answer settles while its question is on screen.
  let hold = true;
  await page.route("**/*", (route) =>
    hold && route.request().method() === "POST"
      ? route.abort()
      : route.fallback(),
  );
  await context.setOffline(false);
  await page.goto(`/practice?item=${itemId}`);
  await expect(
    page.getByRole("button", { name: "Choose an answer" }),
  ).toBeVisible();
  hold = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator('[data-live-region="polite"]')).toHaveText(
    /Synced 1 queued answer/,
  );
  await expect(
    page.getByRole("button", { name: "Choose an answer" }),
  ).toBeVisible();
});
