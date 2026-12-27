// Better Auth's guest-enabled configuration applies a longer cookie lifetime
// globally. Reviewer, lead reviewer, admin, and agent sessions always expire
// from their original issue time (8-hour hard limit), while student accounts
// receive a multi-day renewable learner session.
export const INVITED_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
export const STUDENT_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

function parseTimestamp(value: Date | string | null | undefined): number {
  return value instanceof Date
    ? value.getTime()
    : typeof value === "string"
      ? Date.parse(value)
      : NaN;
}

export function invitedSessionIsCurrent(
  issued: Date | string | null | undefined,
  now = Date.now(),
) {
  const timestamp = parseTimestamp(issued);
  const age = now - timestamp;
  return (
    Number.isFinite(age) &&
    age >= 0 &&
    age < INVITED_SESSION_MAX_AGE_SECONDS * 1000
  );
}

export function studentSessionIsCurrent(
  lastActive: Date | string | null | undefined,
  expiresAt: Date | string | null | undefined,
  now = Date.now(),
) {
  const activeTs = parseTimestamp(lastActive);
  const expiresTs = parseTimestamp(expiresAt);
  const idleAge = now - activeTs;
  return (
    Number.isFinite(idleAge) &&
    idleAge >= 0 &&
    idleAge < STUDENT_SESSION_MAX_AGE_SECONDS * 1000 &&
    Number.isFinite(expiresTs) &&
    expiresTs > now
  );
}

export function sessionIsCurrentForRole(
  role: string | null | undefined,
  session: {
    createdAt: Date | string | null | undefined;
    updatedAt?: Date | string | null | undefined;
    expiresAt?: Date | string | null | undefined;
  },
  now = Date.now(),
) {
  if (role === "student") {
    return studentSessionIsCurrent(
      session.updatedAt ?? session.createdAt,
      session.expiresAt,
      now,
    );
  }
  return invitedSessionIsCurrent(session.createdAt, now);
}
