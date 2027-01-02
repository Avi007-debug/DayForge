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
| `npm run db:docs` | Rewrites the database guide. `db:generate` also does this |
| `npm run db:migrate` | Applies migrations to `DATABASE_URL` |

## How planning works

1. **Interpret.** Your prompt becomes structured operations: add, set or remove a range, count, topic or one-off. Groq, Gemini, OpenRouter and Ollama are tried in the order you choose; the built-in rules are always last. Replies are checked against a schema, and rejected if they contain amounts you didn't type or lose a range you did.
2. **Merge.** Operations are applied to the current sprint's items (`src/server/planner/items.ts`).
3. **Schedule.** `src/server/planner/schedule.ts` divides the work. It is ordinary code, not AI, and checks that every number is planned exactly once before returning. Each subtask's work is levelled over its days, so none is empty while another is full.

Finished, hand-edited and hand-added tasks are never moved by an update. Any one-time task can be put in the sprint by hand; it gets an item of its own (`src/server/planner/manual.ts`). A preview is saved as a draft and only changes the sprint when applied; if the sprint changed in between, it asks you to preview again.

## AI providers

New users can add their own Groq or Gemini key during setup, or later in **Settings > AI**. Without one, they share the app-wide keys. Saved keys take priority. They are encrypted with AES-256-GCM using `APP_SECRET` and never sent back to the browser. Set the app-wide keys in `.env.local`.

Ollama is reached from the server, so it works when DayForge runs on the same machine or network. A copy hosted on Vercel can't reach Ollama on your laptop, so it is hidden there.

## Deploy to Vercel and Supabase

Follow [NEXT_STEPS.md](NEXT_STEPS.md). In short: create a Supabase database, run `npm run db:migrate`, add the environment variables in Vercel, and schedule a call to `/api/cron/tick` every minute, because Vercel functions sleep between requests.

On a server that stays running (`npm start`), reminders are sent without this step.

Supabase is used as the Postgres database. Sign-in is handled by the app, so it works the same with or without Supabase. Every table has row-level security on with no policies, so Supabase's public API exposes nothing.

### Optional services

- **Forgot-password emails:** set `SMTP_USER` and `SMTP_PASS`. With Gmail, use your address and an [app password](https://myaccount.google.com/apppasswords). Until both are set, the sign-in page has no "Forgot your password?" link.
- **Phone-call alarms:** set the three `TWILIO_*` values. Each user must agree and verify their number first.

## What alarms can and can't do

| | DayForge open | DayForge closed |
| --- | --- | --- |
| Alarm | Full screen, with sound until stopped | A notification with Snooze and Dismiss, repeated until you answer it or 10 minutes pass |
| Sound | The one you chose, at your volume | The device's notification sound |
| Limits | The browser needs one tap or key press first | Silent mode, Focus and battery saving can mute or delay it |

No website can ring like the phone's own clock while closed. The Android app below can. On iPhone and iPad, notifications work only after **Share > Add to Home Screen**. Push also needs HTTPS, except on `localhost`.

## Study music

The music button in the header plays quiet focus music, lo-fi hip hop, rain, or any YouTube link you paste. It uses YouTube's own embedded player, so it needs a connection, can show ads, and has to stay visible. To change the three choices, edit `src/lib/music.ts`.

## Working offline

After one visit while signed in, every screen opens without a connection and shows what it last loaded. Tasks can be added, edited, ticked off, deleted and timed; the changes wait on the device and are sent in order on reconnecting. Planning, groups, alarms and settings need a connection to change. Signing out removes everything saved on the device.

`src/lib/offline.ts` keeps the data and the queue, `src/lib/offline-changes.ts` works out what a change does to saved data, and `public/sw.js` keeps the pages. This is off under `npm run dev`; use `npm run build && npm start` to try it.

## Android app

`android/` is a small Kotlin app with no added libraries. It shows the live site, and rings alarms and task reminders through Android itself, so they work with the app closed, the phone locked, no connection, or after a restart.

- **Build:** open `android/` in Android Studio, or run `./gradlew assembleRelease` there with `JAVA_HOME` set to a JDK 17 or 21. The APK is written to `app/build/outputs/apk/release/`.
- **Install:** download the APK from [Releases](https://github.com/Avi007-debug/DayForge/releases/latest) and open it on the phone, or run `adb install -r app-release.apk`.
- **Release:** raise `versionCode` and `versionName` in `android/app/build.gradle.kts`, build, then publish the APK on GitHub Releases with a tag that matches, such as `v2.0`. Copy the APK out of the build folder first, because the next build empties it. Installed apps find it within about 12 hours and link to the download.
- **Widget:** long-press the DayForge icon, then **Widgets**. It lists today's tasks; tap a box to tick one off, a title to open it, or + to add one. Ticks made offline are sent later.
- **Links:** DayForge links open in the app because `public/.well-known/assetlinks.json` lists the fingerprint of the signing key. A different key needs its own fingerprint there.
- **Another site:** change `dayforge.url` in `android/gradle.properties`.
- **Signing:** release builds use `android/keystore.properties` (`storeFile` and `password`) and a key named `dayforge`. Both files are ignored by Git. Back them up: without them, an update can't be installed over the old app. Without `keystore.properties`, the release APK is unsigned; use `assembleDebug` instead.

Alarms changed in the app reach the phone at once. Changes made elsewhere arrive when the app is opened, or about every 15 minutes in the background. The phone reads them from `/api/device`.

## Database

[docs/DATABASE.md](docs/DATABASE.md) lists every table and column and how they connect. [docs/schema.sql](docs/schema.sql) is the same as one SQL file.

## Code map

```
src/db/                Schema and connection
drizzle/               Database migrations
docs/                  Database guide
src/server/planner/    Interpreter, merge rules and scheduler (no database, no network)
src/server/ai/         Providers, fallback and validation
src/server/*.ts        Tasks, sprints, groups, alarms, notifications, background jobs
src/app/api/           Routes: check input, call a service
src/app/(app)/         Screens
android/               Android app
```

## License

[MIT](LICENSE)
