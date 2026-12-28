# DayForge

An AI sprint planner, daily task tracker, calendar, alarm clock and accountability app. Next.js, React, TypeScript, Tailwind, Postgres.

## Run it

```bash
npm install
npm run dev
```

You need Node.js 22 or newer. Open http://localhost:3000. Nothing else is needed: the first run creates `.env.local` with fresh secrets, and data is kept in an embedded Postgres database in `.data/`.

For a faster production build on your own machine: `npm run build && npm start`.

| Command | What it does |
| --- | --- |
| `npm test` | Planner, date and quick-add tests |
| `npm run test:e2e` | Builds, then tests the API and the interface in Chrome with a throwaway database |
| `npm run seed:demo` | With the app running, creates two demo accounts. Never runs by itself |
| `npm run db:generate` | Creates a migration after you change `src/db/schema.ts` |
| `npm run db:migrate` | Applies migrations to `DATABASE_URL` |

## How planning works

1. **Interpret.** Your prompt becomes structured operations: add, set or remove a range, count, topic or one-off. Groq, Gemini, OpenRouter and Ollama are tried in the order you choose; the built-in rules are always last. Replies are checked against a schema, and rejected if they contain amounts you didn't type or lose a range you did.
2. **Merge.** Operations are applied to the current sprint's items (`src/server/planner/items.ts`).
3. **Schedule.** `src/server/planner/schedule.ts` divides the work. It is ordinary code, not AI, and checks that every number is planned exactly once before returning.

Finished and hand-edited tasks are never moved by an update. A preview is saved as a draft and only changes the sprint when applied; if the sprint changed in between, it asks you to preview again.

## AI providers

Add keys in **Settings > AI**. They are encrypted with AES-256-GCM using `APP_SECRET` and never sent back to the browser. You can instead set app-wide keys in `.env.local`.

Ollama is reached from the server, so it works when DayForge runs on the same machine or network. A copy hosted on Vercel can't reach Ollama on your laptop.

## Deploy to Vercel and Supabase

Follow [NEXT_STEPS.md](NEXT_STEPS.md). In short: create a Supabase database, run `npm run db:migrate`, add the environment variables in Vercel, and schedule a call to `/api/cron/tick` every minute, because Vercel functions sleep between requests.

On a server that stays running (`npm start`), reminders are sent without this step.

Supabase is used as the Postgres database. Sign-in is handled by the app, so it works the same with or without Supabase. Every table has row-level security on with no policies, so Supabase's public API exposes nothing.

### Optional services

- **Phone-call alarms:** set the three `TWILIO_*` values. Each user must agree and verify their number first.

## What alarms can and can't do

| | DayForge open | DayForge closed |
| --- | --- | --- |
| Alarm | Full screen, with sound until stopped | A notification with Snooze and Dismiss, repeated until you answer it or 10 minutes pass |
| Sound | The one you chose, at your volume | The device's notification sound |
| Limits | The browser needs one tap or key press first | Silent mode, Focus and battery saving can mute or delay it |

No website can ring like the phone's own clock while closed. On iPhone and iPad, notifications work only after **Share > Add to Home Screen**. Push also needs HTTPS, except on `localhost`.

## Code map

```
src/db/                Schema and connection
src/server/planner/    Interpreter, merge rules and scheduler (no database, no network)
src/server/ai/         Providers, fallback and validation
src/server/*.ts        Tasks, sprints, groups, alarms, notifications, background jobs
src/app/api/           Routes: check input, call a service
src/app/(app)/         Screens
```

## License

[MIT](LICENSE)
