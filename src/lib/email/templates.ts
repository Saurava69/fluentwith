// Plain-HTML email templates. Two emails for v1:
//   - welcome: sent once after first sign-in
//   - weeklySummary: sent every Sunday with the user's stats + one CTA
//
// We avoid React Email here on purpose - keeps the bundle small and lets the
// emails work without a build step in Inngest jobs.

const APP_URL = process.env.APP_URL || "http://localhost:3001";

interface BaseArgs {
  /** Display name. Falls back to the local part of the email. */
  name: string | null;
}

const HEADER = `
<div style="background:#161412;color:#fbfaf7;padding:14px 24px;font-family:-apple-system,Segoe UI,Roboto,sans-serif;display:flex;align-items:center;gap:8px;">
  <img src="${APP_URL}/android-chrome-192x192.png" alt="" width="24" height="24" style="border-radius:6px;background:#fff;" />
  <span style="font-size:14px;font-weight:600;letter-spacing:0.02em;">fluentwith</span>
</div>
`;

const FOOTER = `
<div style="margin-top:32px;padding:18px 24px;background:#f3f0ea;color:#8b837a;font-size:12px;font-family:-apple-system,Segoe UI,Roboto,sans-serif;">
  <p style="margin:0 0 6px;">You're getting this because you signed up at fluentwith.</p>
  <p style="margin:0;">
    <a href="${APP_URL}/account" style="color:#8b837a;">Manage notifications</a> ·
    <a href="${APP_URL}/privacy" style="color:#8b837a;">Privacy</a> ·
    <a href="${APP_URL}/help" style="color:#8b837a;">Help</a>
  </p>
</div>
`;

function bodyShell(content: string): string {
  return `<!doctype html>
<html><body style="margin:0;background:#fbfaf7;color:#161412;">
${HEADER}
<div style="padding:24px;font-family:-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.55;font-size:15px;">
${content}
</div>
${FOOTER}
</body></html>`;
}

// ─── Welcome ───────────────────────────────────────────────────────────────
export function welcomeEmail({ name }: BaseArgs): { subject: string; html: string; text: string } {
  const greeting = name ? `Hi ${name},` : "Hi there,";
  const subject = "Welcome to fluentwith - your first session is one tap away";

  const html = bodyShell(`
    <p>${greeting}</p>
    <p>Welcome to fluentwith. You're set up - pick a scenario, start talking, get a structured report after.</p>
    <p>A few things that work better than you'd expect:</p>
    <ul style="padding-left:20px;margin:12px 0;">
      <li><b>Use voice.</b> Hit the mic, speak full sentences, edit if you want, then send. The textarea is there for fixes - not your whole turn.</li>
      <li><b>Don't worry about mistakes.</b> The report tells you what to fix; the partner stays in character and won't correct you mid-conversation.</li>
      <li><b>Try Interview mode if you've got something coming up.</b> Priya doesn't go easy.</li>
    </ul>
    <p style="margin:24px 0;">
      <a href="${APP_URL}/app" style="display:inline-block;background:#161412;color:#fbfaf7;padding:10px 20px;border-radius:999px;text-decoration:none;font-weight:500;">Start your first session</a>
    </p>
    <p style="color:#8b837a;font-size:13px;">If you have questions, just reply to this email.</p>
  `);

  const text = `${greeting}

Welcome to fluentwith. You're set up - pick a scenario, start talking, get a structured report after.

A few things that work better than you'd expect:
• Use voice. Hit the mic, speak full sentences, edit if you want, then send.
• Don't worry about mistakes. The report tells you what to fix.
• Try Interview mode if you've got something coming up.

Start your first session: ${APP_URL}/app

If you have questions, just reply to this email.`;

  return { subject, html, text };
}

// ─── Weekly summary ────────────────────────────────────────────────────────
export interface WeeklySummaryArgs extends BaseArgs {
  sessionsThisWeek: number;
  totalSpeakingMinutes: number;
  topMistakeCategory: string | null;
  biggestImprovement: string | null;
  drillsQueued: number;
}

export function weeklySummaryEmail(a: WeeklySummaryArgs): { subject: string; html: string; text: string } {
  const greeting = a.name ? `Hi ${a.name},` : "Hi there,";
  const subject =
    a.sessionsThisWeek === 0
      ? "Quick check-in from fluentwith"
      : `${a.sessionsThisWeek} ${a.sessionsThisWeek === 1 ? "session" : "sessions"} this week - your summary`;

  const stats =
    a.sessionsThisWeek === 0
      ? `<p>You haven't run a session this week. Even five minutes counts - pick a casual one and get back in.</p>`
      : `<p>You ran <b>${a.sessionsThisWeek} ${a.sessionsThisWeek === 1 ? "session" : "sessions"}</b> this week, totaling <b>${a.totalSpeakingMinutes} minutes</b> of speaking practice.</p>`;

  const focus = a.topMistakeCategory
    ? `<p><b>What to watch:</b> the pattern that came up most was <code>${a.topMistakeCategory}</code>. Today's drill targets it.</p>`
    : "";

  const improvement = a.biggestImprovement
    ? `<p><b>What's improving:</b> ${a.biggestImprovement}.</p>`
    : "";

  const drillCta =
    a.drillsQueued > 0
      ? `<p style="margin:24px 0;">
           <a href="${APP_URL}/app/drills" style="display:inline-block;background:#161412;color:#fbfaf7;padding:10px 20px;border-radius:999px;text-decoration:none;font-weight:500;">${a.drillsQueued} ${a.drillsQueued === 1 ? "drill" : "drills"} waiting</a>
         </p>`
      : `<p style="margin:24px 0;">
           <a href="${APP_URL}/app" style="display:inline-block;background:#161412;color:#fbfaf7;padding:10px 20px;border-radius:999px;text-decoration:none;font-weight:500;">Start a session</a>
         </p>`;

  const html = bodyShell(`
    <p>${greeting}</p>
    ${stats}
    ${focus}
    ${improvement}
    ${drillCta}
  `);

  const lines: string[] = [greeting, ""];
  if (a.sessionsThisWeek === 0) {
    lines.push("You haven't run a session this week. Even five minutes counts.");
  } else {
    lines.push(
      `You ran ${a.sessionsThisWeek} ${a.sessionsThisWeek === 1 ? "session" : "sessions"} this week (${a.totalSpeakingMinutes} minutes of speaking).`,
    );
  }
  if (a.topMistakeCategory) lines.push(`Watch: ${a.topMistakeCategory}.`);
  if (a.biggestImprovement) lines.push(`Improving: ${a.biggestImprovement}.`);
  lines.push("", a.drillsQueued > 0 ? `${a.drillsQueued} drill(s) waiting: ${APP_URL}/app/drills` : `Start a session: ${APP_URL}/app`);
  return { subject, html, text: lines.join("\n") };
}

