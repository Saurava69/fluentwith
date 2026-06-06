// Email client.
//
// Uses Nodemailer with whatever SMTP provider you configure via env. Common
// choices:
//   - SMTP_URL=smtps://USER:PASS@smtp.gmail.com:465  (Gmail with app password)
//   - SMTP_URL=smtp://USER:PASS@smtp.your-domain.com:587
//   - SMTP_URL=smtps://apikey:KEY@smtp.sendgrid.net:465
//   - SMTP_URL=smtps://AKIA...:KEY@email-smtp.us-east-1.amazonaws.com:465  (AWS SES)
//
// Plus EMAIL_FROM (the From: header, e.g. "fluentwith <hello@yourdomain.com>")
// and APP_URL (used in templates for links back to the app).
//
// If SMTP_URL is unset, sendEmail() logs the message and returns ok - useful
// for local dev without a real SMTP account.
//
// SECURITY: Two open Nodemailer CVEs (vvjj-xcjg-gr5g - SMTP command injection
// via CRLF in transport `name`; c7w3-x93f-qmm8 - `envelope.size` injection)
// are NOT fixable while Auth.js v5 pins nodemailer ^7.x. They're not
// exploitable in OUR code path: the transport is built from a fixed env URL
// (no caller-controlled `name`), and sendMail() below never sets `envelope`.
// `to` is always either an email we ourselves looked up from a verified
// users.email column or a string we generated. Re-audit these CVEs the next
// time Auth.js bumps the peer.

import nodemailer, { type Transporter } from "nodemailer";

const FROM = process.env.EMAIL_FROM || "fluentwith <noreply@fluentwith.com >";

let transporter: Transporter | null = null;
let warnedNoSmtp = false;

function getTransporter(): Transporter | null {
  if (transporter) return transporter;
  const url = process.env.SMTP_URL;
  if (!url) return null;
  transporter = nodemailer.createTransport(url);
  return transporter;
}

export interface SendOptions {
  to: string;
  subject: string;
  /** Plain-text body. Always provided as the fallback. */
  text: string;
  /** Optional HTML body. */
  html?: string;
}

export async function sendEmail(opts: SendOptions): Promise<{ ok: boolean; reason?: string }> {
  const t = getTransporter();
  if (!t) {
    if (!warnedNoSmtp) {
      console.warn("[email] SMTP_URL not set - email is disabled. Subject:", opts.subject);
      warnedNoSmtp = true;
    }
    return { ok: false, reason: "smtp-not-configured" };
  }

  try {
    const info = await t.sendMail({
      from: FROM,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });
    console.log(`[email] sent to ${opts.to} subj="${opts.subject}" id=${info.messageId}`);
    return { ok: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[email] send failed:", message);
    return { ok: false, reason: message };
  }
}
