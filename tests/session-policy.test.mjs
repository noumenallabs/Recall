import assert from 'node:assert/strict';
import {test} from 'node:test';
import {invitedSessionIsCurrent,INVITED_SESSION_MAX_AGE_SECONDS} from '../lib/session-policy.ts';

test('invited sessions have a hard eight-hour window from original issue time', () => {
 const issued = new Date('2026-12-11T00:00:00Z');
 const expires = issued.getTime() + INVITED_SESSION_MAX_AGE_SECONDS * 1000;
 assert.equal(INVITED_SESSION_MAX_AGE_SECONDS, 28800);
 assert.equal(invitedSessionIsCurrent(issued, expires - 1), true);
 assert.equal(invitedSessionIsCurrent(issued, expires), false);
 assert.equal(invitedSessionIsCurrent(issued.toISOString(), expires + 1), false);
 assert.equal(invitedSessionIsCurrent(issued, issued.getTime() - 1), false);
 assert.equal(invitedSessionIsCurrent(null, expires), false);
 assert.equal(invitedSessionIsCurrent('invalid date', expires), false);
});
