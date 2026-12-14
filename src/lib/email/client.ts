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
// SECURITY: As of Dec 2026 we run nodemailer 10.6.7 as a direct dep. npm's
// peer-dep resolver prints `invalid peer "^7.0.7 || ^8.0.5"` warnings for
// Auth.js's @auth/core because it wants an older major, but that peer path
// is DEAD CODE in our bundle — we don't use @auth/core's Nodemailer email
// provider (only the Google OAuth provider via next-auth), so @auth/core's
// `providers/nodemailer.js` is never actually loaded. All the 2026 CVEs
// (addressparser DoS, DKIM O(n²), SMTP command injection via CRLF,
// envelope.size injection, TLS servername reuse, etc.) are patched in
// 10.1.4+, and we stay on 10.6.x. Our code uses only `createTransport(url)`
// + `sendMail({ from, to, subject, text, html })` — stable surface across
// nodemailer 7-10. Re-audit if we ever add an email-based auth provider.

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
