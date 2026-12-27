import assert from "node:assert/strict";
import { test } from "node:test";
import {
  invitedSessionIsCurrent,
  INVITED_SESSION_MAX_AGE_SECONDS,
  STUDENT_SESSION_MAX_AGE_SECONDS,
  studentSessionIsCurrent,
  sessionIsCurrentForRole,
} from "../lib/session-policy.ts";

test("invited sessions have a hard eight-hour window from original issue time", () => {
  const issued = new Date("2026-12-11T00:00:00Z");
  const expires = issued.getTime() + INVITED_SESSION_MAX_AGE_SECONDS * 1000;
  assert.equal(INVITED_SESSION_MAX_AGE_SECONDS, 28800);
  assert.equal(invitedSessionIsCurrent(issued, expires - 1), true);
  assert.equal(invitedSessionIsCurrent(issued, expires), false);
  assert.equal(
    invitedSessionIsCurrent(issued.toISOString(), expires + 1),
    false,
  );
  assert.equal(invitedSessionIsCurrent(issued, issued.getTime() - 1), false);
  assert.equal(invitedSessionIsCurrent(null, expires), false);
  assert.equal(invitedSessionIsCurrent("invalid date", expires), false);
});

test("students get multi-day renewable sessions while reviewers and leads keep the 8-hour absolute limit", () => {
  const issued = new Date("2026-12-01T00:00:00Z");
  const refreshed = new Date("2026-12-10T00:00:00Z");
  const expiresAt = new Date("2027-01-10T00:00:00Z");
  const afterTenDays = new Date("2026-12-11T00:00:00Z").getTime();

  assert.equal(STUDENT_SESSION_MAX_AGE_SECONDS, 30 * 24 * 60 * 60);
  assert.equal(
    studentSessionIsCurrent(refreshed, expiresAt, afterTenDays),
    true,
  );
  assert.equal(
    sessionIsCurrentForRole(
      "student",
      { createdAt: issued, updatedAt: refreshed, expiresAt },
      afterTenDays,
    ),
    true,
  );

  // Reviewers, lead reviewers, admins, and unknown roles strictly expire 8 hours after createdAt.
  for (const role of [
    "reviewer",
    "lead_reviewer",
    "admin",
    "agent_service",
    null,
    undefined,
  ]) {
    assert.equal(
      sessionIsCurrentForRole(
        role,
        { createdAt: issued, updatedAt: refreshed, expiresAt },
        afterTenDays,
      ),
      false,
      `role=${String(role)} should expire after 8 hours`,
    );
    assert.equal(
      sessionIsCurrentForRole(
        role,
        { createdAt: issued, updatedAt: issued, expiresAt },
        issued.getTime() + 60_000,
      ),
      true,
      `role=${String(role)} should be valid within 8 hours`,
    );
  }

  // Student session expires if idle past STUDENT_SESSION_MAX_AGE_SECONDS or past expiresAt.
  const pastIdle = refreshed.getTime() + STUDENT_SESSION_MAX_AGE_SECONDS * 1000;
  assert.equal(
    studentSessionIsCurrent(refreshed, new Date(pastIdle + 60_000), pastIdle),
    false,
  );
  assert.equal(
    studentSessionIsCurrent(
      refreshed,
      new Date(afterTenDays - 1),
      afterTenDays,
    ),
    false,
  );
});
