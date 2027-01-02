import {createTransport, type Transporter} from 'nodemailer';
import type SMTPPool from 'nodemailer/lib/smtp-pool';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';

export interface SmtpPoolOptions {
  pool: true;
  maxConnections?: number;
  maxMessages?: number;
  connectionTimeout?: number;
  greetingTimeout?: number;
  socketTimeout?: number;
}

export function buildSmtpTransportOptions(smtp: string, localMail: boolean): SMTPTransport.Options;
export function buildSmtpTransportOptions(
  smtp: string,
  localMail: boolean,
  pool: SmtpPoolOptions,
): SMTPPool.Options;
export function buildSmtpTransportOptions(
  smtp: string,
  localMail: boolean,
  pool?: SmtpPoolOptions,
): SMTPTransport.Options | SMTPPool.Options {
  const endpoint = new URL(smtp);
  const secure = endpoint.protocol === 'smtps:';
  const base: SMTPTransport.Options = {
    host: endpoint.hostname,
    port: Number(endpoint.port || (secure ? 465 : 587)),
    secure,
    auth: endpoint.username
      ? {
          user: decodeURIComponent(endpoint.username),
          pass: decodeURIComponent(endpoint.password),
        }
      : undefined,
    requireTLS: !secure && !localMail,
    tls: {rejectUnauthorized: true},
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  };
  if (pool) {
    const {connectionTimeout, greetingTimeout, socketTimeout, ...poolOnly} = pool;
    return {
      ...poolOnly,
      ...base,
      ...(connectionTimeout !== undefined ? {connectionTimeout} : {}),
      ...(greetingTimeout !== undefined ? {greetingTimeout} : {}),
      ...(socketTimeout !== undefined ? {socketTimeout} : {}),
    };
  }
  return base;
}

export function createSmtpTransport(
  smtp: string,
  localMail: boolean,
): Transporter<SMTPTransport.SentMessageInfo, SMTPTransport.Options>;
export function createSmtpTransport(
  smtp: string,
  localMail: boolean,
  pool: SmtpPoolOptions,
): Transporter<SMTPPool.SentMessageInfo, SMTPPool.Options>;
export function createSmtpTransport(
  smtp: string,
  localMail: boolean,
  pool?: SmtpPoolOptions,
):
  | Transporter<SMTPTransport.SentMessageInfo, SMTPTransport.Options>
  | Transporter<SMTPPool.SentMessageInfo, SMTPPool.Options> {
  if (pool) {
    return createTransport(buildSmtpTransportOptions(smtp, localMail, pool));
  }
  return createTransport(buildSmtpTransportOptions(smtp, localMail));
}
