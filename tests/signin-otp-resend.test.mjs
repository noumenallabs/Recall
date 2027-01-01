import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {test} from 'node:test';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const harness = {
  otpRequestCalls: [],
  otpVerifyCalls: [],
  otpRequestImpl: async () => {},
  otpVerifyImpl: async () => false,
  redirects: [],
};

globalThis.__RECALL_SIGNIN_RESEND_TEST__ = harness;

const VIRTUAL_MODULES = {
  'virtual:signin-session': `
    const h = globalThis.__RECALL_SIGNIN_RESEND_TEST__;
    export async function otpRequest(email) {
      h.otpRequestCalls.push(email);
      return h.otpRequestImpl(email);
    }
    export async function otpVerify(email, token) {
      h.otpVerifyCalls.push({email, token});
      return h.otpVerifyImpl(email, token);
    }
    export async function endSession() {}
    export function errorCode() { return undefined; }
    export async function guestUpgradeOtpRequest() {}
    export async function guestUpgradeOtpVerify() { return {status: 'invalid'}; }
    export async function guestUpgradeResolveConflict() { return {ok: false, message: 'err'}; }
    export async function review() { return true; }
  `,
  'virtual:signin-navigation': `
    const h = globalThis.__RECALL_SIGNIN_RESEND_TEST__;
    export function redirect(url) {
      h.redirects.push(url);
      throw new Error('NEXT_REDIRECT:' + url);
    }
  `,
  'virtual:signin-cache': `
    export function revalidatePath() {}
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../lib/session' && context.parentURL?.endsWith('/app/actions.ts')) {
      return {url: 'virtual:signin-session', shortCircuit: true};
    }
    if (specifier === 'next/navigation') {
      return {url: 'virtual:signin-navigation', shortCircuit: true};
    }
    if (specifier === 'next/cache') {
      return {url: 'virtual:signin-cache', shortCircuit: true};
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url in VIRTUAL_MODULES) {
      return {format: 'module', source: VIRTUAL_MODULES[url], shortCircuit: true};
    }
    return nextLoad(url, context);
  },
});

function formOf(entries) {
  const form = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    form.set(k, v);
  }
  return form;
}

test('signIn preserves email on different=1, supports resend=1 with updated sentAt, and preserves sentAt on code errors', async () => {
  const {signIn} = await import('../app/actions.ts');

  harness.otpRequestCalls = [];
  harness.otpVerifyCalls = [];
  harness.otpRequestImpl = async () => {};
  harness.otpVerifyImpl = async () => false;

  // 1. Initial email step requests OTP and returns sentAt.
  const sent = await signIn({step: 'email'}, formOf({email: ' Student@Medical.Edu '}));
  assert.equal(sent.step, 'code');
  assert.equal(sent.email, 'student@medical.edu');
  assert.equal(sent.tone, 'ok');
  assert.equal(sent.message, 'If this address is invited, a code will arrive shortly.');
  assert.equal(typeof sent.sentAt, 'number');
  assert.deepEqual(harness.otpRequestCalls, ['student@medical.edu']);

  // 2. Clicking "Use a different email" (different=1) keeps the email address.
  const back = await signIn(sent, formOf({different: '1', email: sent.email}));
  assert.deepEqual(back, {step: 'email', email: 'student@medical.edu'});

  // 3. Invalid token format preserves sentAt so the resend cooldown is not reset.
  const badFormat = await signIn(sent, formOf({email: sent.email, token: 'abc'}));
  assert.equal(badFormat.step, 'code');
  assert.equal(badFormat.email, 'student@medical.edu');
  assert.equal(badFormat.sentAt, sent.sentAt);
  assert.equal(badFormat.tone, 'error');
  assert.equal(badFormat.message, 'Enter the 6 to 10 digit numeric code from your email.');
  assert.equal(harness.otpVerifyCalls.length, 0);

  // 4. Failed otpVerify preserves sentAt so the resend cooldown is not reset.
  const wrongCode = await signIn(sent, formOf({email: sent.email, token: '123456'}));
  assert.equal(wrongCode.step, 'code');
  assert.equal(wrongCode.email, 'student@medical.edu');
  assert.equal(wrongCode.sentAt, sent.sentAt);
  assert.equal(wrongCode.tone, 'error');
  assert.equal(wrongCode.message, 'That code is invalid or expired. Try again or request a new code.');
  assert.deepEqual(harness.otpVerifyCalls, [{email: 'student@medical.edu', token: '123456'}]);

  // 5. Resend on the code step calls otpRequest, returns generic copy, and advances sentAt.
  const resent = await signIn(wrongCode, formOf({resend: '1', email: sent.email}));
  assert.equal(resent.step, 'code');
  assert.equal(resent.email, 'student@medical.edu');
  assert.equal(resent.tone, 'ok');
  assert.equal(resent.message, 'If this address is invited, a new code will arrive shortly.');
  assert.equal(typeof resent.sentAt, 'number');
  assert.ok(resent.sentAt > sent.sentAt, 'resend must return a newer sentAt timestamp');
  assert.deepEqual(harness.otpRequestCalls, ['student@medical.edu', 'student@medical.edu']);

  // 6. Resend swallows provider errors and still returns generic confirmation copy.
  harness.otpRequestImpl = async () => {
    throw new Error('SMTP temporary error');
  };
  const resentAfterError = await signIn(resent, formOf({resend: '1'}));
  assert.equal(resentAfterError.step, 'code');
  assert.equal(resentAfterError.email, 'student@medical.edu');
  assert.equal(resentAfterError.tone, 'ok');
  assert.equal(resentAfterError.message, 'If this address is invited, a new code will arrive shortly.');
  assert.ok(resentAfterError.sentAt > resent.sentAt);

  // 7. Missing state.email on resend falls back to form.get('email') and errors back to email step when invalid.
  harness.otpRequestImpl = async () => {};
  const fallbackResend = await signIn({step: 'code', sentAt: 100}, formOf({resend: '1', email: 'fallback@medical.edu'}));
  assert.equal(fallbackResend.step, 'code');
  assert.equal(fallbackResend.email, 'fallback@medical.edu');
  assert.ok(fallbackResend.sentAt > 100);

  const missingEmailResend = await signIn({step: 'code', sentAt: 100}, formOf({resend: '1'}));
  assert.deepEqual(missingEmailResend, {
    step: 'email',
    tone: 'error',
    message: 'Enter your invited email address.',
  });
});

test('app/access.tsx and app/sign-in/page.tsx wire cooldown, signin-code FAQ, and buildSupportHref', () => {
  const access = src('app/access.tsx');
  const signInPage = src('app/sign-in/page.tsx');

  // Email preservation and token field reset key.
  assert.match(access, /defaultValue=\{state\.email \?\? ''\}/);
  assert.match(access, /key=\{state\.sentAt \?\? 'code'\}/);

  // Inline resend button with 30-second cooldown and relabeled email-switch button.
  assert.match(access, /RESEND_COOLDOWN_SECONDS = 30/);
  assert.match(access, /name="resend"/);
  assert.match(access, /Resend code \(\$\{cooldown\}s\)/);
  assert.match(access, /Use a different email/);
  assert.doesNotMatch(access, /Start again/);

  // Collapsible sign-in code help disclosure using SUPPORT_FAQ_ITEMS ('signin-code') and buildSupportHref.
  assert.match(access, /SUPPORT_FAQ_ITEMS/);
  assert.match(access, /'signin-code'/);
  assert.match(access, /Didn’t get a code\?/);
  assert.match(access, /buildSupportHref\(\{subject:\s*'Recall sign-in code help'\}\)/);
  assert.match(access, /Contact support/);

  // Signed-out /sign-in page exposes a compact support link.
  assert.match(signInPage, /buildSupportHref\(\{subject:\s*'Recall sign-in help'\}\)/);
  assert.match(signInPage, /Contact support/);
});
