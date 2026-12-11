// Better Auth's guest-enabled configuration applies a longer cookie lifetime
// globally. Application authorization still expires non-guest sessions from
// their original issue time, not their last refresh.
export const INVITED_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

export function invitedSessionIsCurrent(issued: Date | string | null | undefined, now = Date.now()) {
  const timestamp = issued instanceof Date ? issued.getTime() : typeof issued === 'string' ? Date.parse(issued) : NaN;
  const age = now - timestamp;
  return Number.isFinite(age) && age >= 0 && age < INVITED_SESSION_MAX_AGE_SECONDS * 1000;
}
