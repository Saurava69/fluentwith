# fluentwith - AI Speaking Partner

[fluentwith.com](https://fluentwith.com) - voice-to-voice conversation practice with an AI partner. Real-time signal feedback. Structured post-session reports. Personalized drills built around recurring mistakes.

## Quickstart

```bash
npm install
cp .env.local.example .env.local
# Fill the env values (DATABASE_URL, AUTH_*, AI provider credentials, etc.)

# Local Postgres (one-time)
docker run -d --name pg-english -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=english_practice postgres:16

# Apply schema
npm run db:push

# Run Next.js
npm run dev

# In a second terminal: Inngest dev server (auto-discovers /api/inngest)
npx inngest-cli@latest dev
```

Open http://localhost:3001 in Chrome or Edge (Web Speech API required for STT; Firefox/Safari fall back to typed input).

The Inngest dev UI runs at http://localhost:8288 - you can replay events, inspect step output, and time-travel debug the personalization pipeline.

## Stack

- Next.js 15 (App Router) · TypeScript · Tailwind v4
- AI service: Claude Sonnet + Haiku (when deployed)
- Speech: browser-native Web Speech API (STT) + SpeechSynthesis (TTS)
- Auth: Auth.js v5 with Google OAuth
- DB: Postgres + Drizzle ORM
- Background jobs: Inngest (mistake extraction, exercise generation, profile refresh, weekly digest, account purge)
- Email: Nodemailer (any SMTP provider)
- Error tracking: Sentry (optional; no-ops if `SENTRY_DSN` is unset)

## Routes

```
/                        Marketing landing
/login                   Google sign-in
/onboarding              First-time goal/language/level intake
/help                    FAQs + support email
/privacy, /terms         Legal
/account                 Account management (export, delete)

/app                     User dashboard (auth required)
/app/practice/[mode]     Voice-to-voice session
/app/report/[sessionId]  Post-session report
/app/history             Session history
/app/drills              Personalized drills
/app/progress            Brief, trends, top patterns

/api/auth/*              Auth.js
/api/sessions            Create/end/analyze sessions
/api/chat                Streaming SSE chat turn
/api/me/*                User-scoped read APIs + export + delete
/api/exercises/[id]/*    Drill attempt + dismiss
/api/inngest             Background job webhook
```

## Personalization loop

1. End a session → analyzer produces `annotatedTurns`.
2. Inngest extracts each annotation into a typed `Mistake` with a stable `ruleKey`.
3. When a `ruleKey` accumulates ≥3 active mistakes, a targeted exercise is generated and queued.
4. The user sees the drill on `/app/drills`, attempts it, gets scored.
5. Correct attempts mark the rule as fixed and trigger a profile refresh.
6. Daily cron rebuilds the profile snapshot; the chat agent reads the brief on every turn.

## Production deploy notes

### Database

Use any managed Postgres (Aiven 5 GB hobby tier, Neon, Vercel Postgres, Supabase). Set `DATABASE_URL` and run `npm run db:migrate` once against the prod URL.

### Vercel deploy

1. Push the repo to GitHub.
2. Import to Vercel.
3. Set env vars (everything in `.env.local.example`). Use a real `APP_URL` like `https://yourdomain.com`.
4. Update Google OAuth redirect URI to `https://yourdomain.com/api/auth/callback/google`.
5. Inngest: add the app at https://app.inngest.com → set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` in Vercel.

### Email

Any SMTP provider works. Common options:
- Gmail with an app password (free, low volume)
- AWS SES (cheap, requires domain verification)
- Resend (great DX, generous free tier)

Set `SMTP_URL` and `EMAIL_FROM`. If left blank, the app logs emails locally instead of sending.

### Status page

Set `NEXT_PUBLIC_STATUS_URL` to your status page URL (Instatus, statuspage.io, or your own); it appears in the footer. Leave blank to hide.

## Setting up Google OAuth (one-time)

1. Go to [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials).
2. Create OAuth client ID → Web application.
3. Authorized redirect URI: `http://localhost:3001/api/auth/callback/google` (and your prod URL).
4. Copy client ID + secret into `.env.local` as `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`.
5. Generate `AUTH_SECRET`: `openssl rand -base64 32`.

## Database commands

```bash
npm run db:generate   # generate a new migration after schema changes
npm run db:migrate    # apply pending migrations (production)
npm run db:push       # push schema directly (dev only - skips migration history)
npm run db:studio     # open Drizzle Studio at https://local.drizzle.studio
```

## Modes

Casual · Job Interview · Workplace · Travel · Networking · Debate · Storytelling - each at Beginner / Intermediate / Advanced.

## Smoke test

After signing in (cookie required), test the chat endpoint via the browser by starting a session at `/app/practice/casual?difficulty=intermediate`. Server logs will show:
- `[modelSelect] ...` once at startup, picking the chat model
- DB queries for the session row, message inserts, and stream completion
