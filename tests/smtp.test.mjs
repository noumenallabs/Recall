import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {buildSmtpTransportOptions} from '../lib/smtp.ts';

describe('buildSmtpTransportOptions', () => {
  it('applies smtps: defaults (port 465, secure: true, requireTLS: false) without pool keys', () => {
    const opts = buildSmtpTransportOptions('smtps://mail.example.com', false);
    assert.deepEqual(opts, {
      host: 'mail.example.com',
      port: 465,
      secure: true,
      auth: undefined,
      requireTLS: false,
      tls: {rejectUnauthorized: true},
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
    assert.equal('pool' in opts, false);
    assert.equal('maxConnections' in opts, false);
    assert.equal('maxMessages' in opts, false);
  });

  it('enforces requireTLS for remote smtp: URLs with default port 587', () => {
    const opts = buildSmtpTransportOptions('smtp://mail.example.com', false);
    assert.equal(opts.host, 'mail.example.com');
    assert.equal(opts.port, 587);
    assert.equal(opts.secure, false);
    assert.equal(opts.requireTLS, true);
    assert.deepEqual(opts.tls, {rejectUnauthorized: true});
    assert.equal(opts.connectionTimeout, 5000);
    assert.equal(opts.greetingTimeout, 5000);
    assert.equal(opts.socketTimeout, 10000);
    assert.equal(opts.auth, undefined);
  });

  it('disables requireTLS for local smtp: URLs when localMail is true', () => {
    const opts = buildSmtpTransportOptions('smtp://localhost:1025', true);
    assert.equal(opts.host, 'localhost');
    assert.equal(opts.port, 1025);
    assert.equal(opts.secure, false);
    assert.equal(opts.requireTLS, false);
    assert.deepEqual(opts.tls, {rejectUnauthorized: true});
  });

  it('respects custom ports for smtps: and smtp: URLs', () => {
    const smtpsCustom = buildSmtpTransportOptions('smtps://mail.example.com:2465', false);
    assert.equal(smtpsCustom.port, 2465);
    assert.equal(smtpsCustom.secure, true);
    assert.equal(smtpsCustom.requireTLS, false);

    const smtpCustom = buildSmtpTransportOptions('smtp://mail.example.com:2525', false);
    assert.equal(smtpCustom.port, 2525);
    assert.equal(smtpCustom.secure, false);
    assert.equal(smtpCustom.requireTLS, true);
  });

  it('decodes percent-encoded credentials and omits auth when username is absent', () => {
    const withAuth = buildSmtpTransportOptions(
      'smtps://user%40example.com:p%40ss%3A%2F%25word@mail.example.com',
      false,
    );
    assert.deepEqual(withAuth.auth, {
      user: 'user@example.com',
      pass: 'p@ss:/%word',
    });

    const withoutAuth = buildSmtpTransportOptions('smtp://mail.example.com', false);
    assert.equal(withoutAuth.auth, undefined);
  });

  it('merges optional pooling settings only when provided', () => {
    const pooled = buildSmtpTransportOptions('smtp://mail.example.com', false, {
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
    });
    assert.deepEqual(pooled, {
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      host: 'mail.example.com',
      port: 587,
      secure: false,
      auth: undefined,
      requireTLS: true,
      tls: {rejectUnauthorized: true},
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });
  });

  it('applies optional timeout overrides on pooled transports without changing default timeouts', () => {
    const customPooled = buildSmtpTransportOptions('smtp://mail.example.com', false, {
      pool: true,
      maxConnections: 8,
      maxMessages: 100,
      connectionTimeout: 1500,
      greetingTimeout: 1500,
      socketTimeout: 2500,
    });
    assert.equal(customPooled.maxConnections, 8);
    assert.equal(customPooled.connectionTimeout, 1500);
    assert.equal(customPooled.greetingTimeout, 1500);
    assert.equal(customPooled.socketTimeout, 2500);

    const authDefault = buildSmtpTransportOptions('smtp://mail.example.com', false);
    assert.equal(authDefault.connectionTimeout, 5000);
    assert.equal(authDefault.greetingTimeout, 5000);
    assert.equal(authDefault.socketTimeout, 10000);
  });
});
