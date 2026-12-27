import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BANK_DIFFICULTIES,
  BANK_SOURCES,
  buildRunUrl,
  formatCursor,
  isValidSeed,
  parseCursor,
  parsePassed,
  parseSetSize,
  remainingAfterCurrent,
  shouldLoadAhead,
} from "../lib/paged-run.ts";

test("isValidSeed accepts only 32 lowercase hex characters", () => {
  assert.equal(isValidSeed("0123456789abcdef0123456789abcdef"), true);
  assert.equal(isValidSeed("0123456789ABCDEF0123456789abcdef"), false);
  assert.equal(isValidSeed("0123456789abcdef"), false);
  assert.equal(isValidSeed("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz"), false);
  assert.equal(isValidSeed(null), false);
  assert.equal(isValidSeed(""), false);
});

test("parseCursor and formatCursor validate 32-hex hash + dot + UUID", () => {
  const hash = "a1b2c3d4e5f60718293a4b5c6d7e8f90";
  const id = "123e4567-e89b-12d3-a456-426614174000";
  const cursor = formatCursor(hash, id);
  assert.deepEqual(parseCursor(cursor), { hash, id });
  assert.equal(parseCursor(`${hash}.not-a-uuid`), null);
  assert.equal(parseCursor(`short.${id}`), null);
  assert.equal(parseCursor(hash), null);
  assert.equal(parseCursor(null), null);
});

test("parseSetSize enforces 10 / 20 / 50 with fallback", () => {
  assert.equal(parseSetSize(10), 10);
  assert.equal(parseSetSize("20"), 20);
  assert.equal(parseSetSize("50"), 50);
  assert.equal(parseSetSize("30"), 20);
  assert.equal(parseSetSize("30", 10), 10);
  assert.equal(parseSetSize(null, 50), 50);
});

test("shouldLoadAhead triggers when within 3 questions of end of loaded buffer", () => {
  // 10 items loaded (indices 0..9):
  // index 5 -> 4 items after current -> false
  // index 6 -> 3 items after current -> true
  assert.equal(shouldLoadAhead(10, 5, true, false), false);
  assert.equal(shouldLoadAhead(10, 6, true, false), true);
  assert.equal(shouldLoadAhead(10, 9, true, false), true);
  // Already fetching or no more pages -> false
  assert.equal(shouldLoadAhead(10, 6, true, true), false);
  assert.equal(shouldLoadAhead(10, 6, false, false), false);
});

test("remainingAfterCurrent stays exact across load-ahead page appends", () => {
  // Pool has 1,252 items. Page 1 loads 10 -> remainingAfterLoaded = 1,242.
  assert.equal(remainingAfterCurrent(10, 0, 1242), 1251); // Q1: 1,251 left after Q1
  assert.equal(remainingAfterCurrent(10, 6, 1242), 1245); // Q7: 1,245 left after Q7
  // Load-ahead fetches page 2 (10 more items) -> loaded=20, remainingAfterLoaded=1,232.
  assert.equal(remainingAfterCurrent(20, 6, 1232), 1245); // Still on Q7 -> exact same 1,245!
  // On Q34 (index 33) with 40 loaded and 1,212 after loaded -> 6 + 1,212 = 1,218 left
  assert.equal(remainingAfterCurrent(40, 33, 1212), 1218);
  // Last question in pool (loaded=14, index=13, remainingAfterLoaded=0) -> 0 left
  assert.equal(remainingAfterCurrent(14, 13, 0), 0);
});

test("buildRunUrl keeps existing query params and updates run + resume position", () => {
  const seed = "0123456789abcdef0123456789abcdef";
  const cur =
    "a1b2c3d4e5f60718293a4b5c6d7e8f90.123e4567-e89b-12d3-a456-426614174000";
  assert.equal(
    buildRunUrl(
      "/bank/practice?subject=Medicine&filter=unseen&size=20",
      seed,
      null,
    ),
    `/bank/practice?subject=Medicine&filter=unseen&size=20&run=${seed}`,
  );
  assert.equal(
    buildRunUrl(
      `/bank/practice?subject=Medicine&filter=unseen&run=${seed}`,
      seed,
      cur,
    ),
    `/bank/practice?subject=Medicine&filter=unseen&run=${seed}&at=${encodeURIComponent(cur)}`,
  );
});

test("the questions-passed count rides with the resume position and survives a reload", () => {
  const seed = "0123456789abcdef0123456789abcdef";
  const cur =
    "a1b2c3d4e5f60718293a4b5c6d7e8f90.123e4567-e89b-12d3-a456-426614174000";
  const url = buildRunUrl(
    `/bank/practice?subject=Medicine&run=${seed}`,
    seed,
    cur,
    7,
  );
  assert.equal(new URL(url, "https://x.invalid").searchParams.get("n"), "7");
  // No position means the start of the run: no count either.
  assert.equal(
    new URL(
      buildRunUrl(url, seed, null, 7),
      "https://x.invalid",
    ).searchParams.get("n"),
    null,
  );
  assert.equal(parsePassed("7"), 7);
  for (const bad of [null, "", "-1", "1e3", "9999999", "x"])
    assert.equal(parsePassed(bad), 0);
});

test("BANK_SOURCES and BANK_DIFFICULTIES expose the canonical bank filter values", () => {
  assert.deepEqual(BANK_SOURCES, [
    "unseen",
    "wrong",
    "guessed_right",
    "confident_miss",
    "due_week",
    "saved",
    "noted",
    "all",
  ]);
  assert.deepEqual(BANK_DIFFICULTIES, ["any", "easy", "medium", "hard"]);
});
