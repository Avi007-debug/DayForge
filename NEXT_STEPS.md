# Next steps

From this zip to a live website. Do the parts in order. Parts 1 to 4 are required, part 5 is optional.

Button names on other websites change now and then, so look for the closest match.

## 1. Run it on the new laptop

1. Install **Node.js 22 or newer** from https://nodejs.org. Check with `node -v`.
2. Unzip the project, open a terminal in the `DayForge` folder, and run:

   ```bash
   npm install
   npm run dev
   ```

3. Open http://localhost:3000 and create an account.

The first run creates a file called `.env.local` with new secret keys. Keep it private and keep a backup. At this point your data is stored on this laptop only, in the `.data` folder. The accounts and tasks from the old laptop are not in the zip.

## 2. Get the AI keys

The app works without any key, because the built-in planner takes over. With a key, it understands freely worded prompts better. One key is enough to start.

| Service | Where to get a key | Name in part 4 |
| --- | --- | --- |
| Google Gemini | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |
| Groq | https://console.groq.com/keys | `GROQ_API_KEY` |
| OpenRouter | https://openrouter.ai/keys | `OPENROUTER_API_KEY` |

You can use a key in two ways:

- **Only for you:** paste it in the app under **Settings > AI**. It is stored encrypted. The status should change to "Ready".
- **For everyone who uses your site:** set it in Vercel in part 4. All your users then share your quota and any cost.

**Ollama** (free, runs on your laptop): install it from https://ollama.com/download, then open **Settings > AI**, which suggests a model for your laptop's memory. It works only when DayForge runs on that laptop. The Vercel site cannot reach it.

## 3. Set up the database (Supabase)

1. Sign up at https://supabase.com and create a project. Pick a region near you, such as Mumbai. Save the database password.
2. In the project, press **Connect** and copy the **Transaction pooler** address. It uses port `6543`.
3. Replace `[YOUR-PASSWORD]` with your password, and add `?sslmode=require` to the end so the connection is encrypted:

   ```
   postgresql://postgres.abcd:PASSWORD@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require
   ```

   If the password contains symbols such as `@`, `#` or `/`, URL-encode them (`@` becomes `%40`, `#` becomes `%23`, `/` becomes `%2F`), or reset it to one with only letters and numbers.
4. Open `.env.local` and put the address after `DATABASE_URL=`.
5. Create the tables:

   ```bash
   npm run db:migrate
   ```

   It should print `Migrations applied.`
6. Restart `npm run dev` and create an account. In Supabase, open **Table Editor > users**. You should see one row.

You don't need Supabase's API keys or its Authentication section. Sign-in is part of the app.

## 4. Deploy on Vercel

### 4.1 Put the code on GitHub

Create an empty **private** repository on GitHub, then run this in the project folder:

```bash
git init -b main
git add .
git status
git commit -m "DayForge"
git remote add origin https://github.com/YOUR-NAME/dayforge.git
git push -u origin main
```

Before you commit, check that `git status` does **not** list `.env.local`. It is already ignored.

### 4.2 Import it

1. Sign in at https://vercel.com with GitHub, choose **Add New > Project**, and import the repository. Keep the detected Next.js settings.
2. Under **Environment Variables**, add these. Copy the values from your `.env.local`:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | The Supabase address from part 3 |
   | `APP_SECRET` | From `.env.local` |
   | `CRON_SECRET` | From `.env.local` |
   | `VAPID_PUBLIC_KEY` | From `.env.local` |
   | `VAPID_PRIVATE_KEY` | From `.env.local` |
   | `VAPID_SUBJECT` | `mailto:` followed by your email address |
   | `APP_URL` | `https://YOUR-PROJECT.vercel.app` with no slash at the end |
   | `GEMINI_API_KEY`, `GROQ_API_KEY` or `OPENROUTER_API_KEY` | Optional, from part 2 |

3. Press **Deploy**.
4. If the final address is different from the `APP_URL` you entered, correct it under **Settings > Environment Variables** and redeploy. Variables only take effect on a new deployment.
5. Under **Settings > Functions**, choose the region closest to your Supabase region. This makes the site noticeably faster.

Don't change `APP_SECRET` later. Saved AI keys could no longer be read.

### 4.3 Turn on reminders

Vercel sleeps between visits, so something has to wake the app every minute. **Without this step, no reminder, alarm notification or daily message is sent while the site is closed.**

1. In Supabase, open **Database > Extensions** and enable `pg_cron` and `pg_net`.
2. Open **SQL Editor**, fill in your address and `CRON_SECRET`, and run:

   ```sql
   select cron.schedule('dayforge-tick', '* * * * *', $$
     select net.http_get(
       url := 'https://YOUR-PROJECT.vercel.app/api/cron/tick',
       headers := '{"Authorization": "Bearer YOUR_CRON_SECRET"}'::jsonb,
       timeout_milliseconds := 30000)
   $$);
   ```

3. Wait two minutes, then run this. `status_code` should be `200`:

   ```sql
   select status_code, content, created from net._http_response order by created desc limit 5;
   ```

   `401` means the secret doesn't match the one in Vercel.

### 4.4 Check the live site

- [ ] Create an account and set your target package.
- [ ] Plan a sprint with `CSES 1-15 questions, System Design 31-40, 2 VC`.
- [ ] In **Settings > AI**, your provider says "Ready".
- [ ] In **Reminders**, turn on notifications for this device and press **Send a test**.
- [ ] Set an alarm two minutes ahead, close the site, and wait for the notification.
- [ ] Create a group and open the invite link from a second account.
- [ ] On a phone: Android, choose **Install app** in the browser menu. iPhone, choose **Share > Add to Home Screen**. On iPhone, notifications work only from the installed app. For alarms that ring with the app closed on Android, see "Android app" in the README.

## 5. Optional extras

**Phone-call alarms (paid)**

1. Create an account at https://www.twilio.com and get a number that can make voice calls. Trial accounts can call only numbers you have verified with Twilio. Check that calls to your country are allowed in the voice geographic permissions.
2. Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER` in Vercel and redeploy.
3. In the app, verify your number under **Settings > Alarms**.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `npm run dev` fails straight away | Check `node -v`. It must be 22 or newer. |
| `password authentication failed` | The password in `DATABASE_URL` is wrong or contains symbols that aren't URL-encoded. See part 3. |
| `relation "users" does not exist` | Run `npm run db:migrate` with the Supabase address in `.env.local`. |
| "Something went wrong on the server" on Vercel | Open the project's **Logs** in Vercel. The usual cause is a missing variable. |
| Reminders don't arrive | Repeat the check in 4.3, then **Send a test** in the app. |
| An AI key is "rejected" | Create a new key and paste it again without spaces. |

`npm test` works on every system. `npm run test:e2e` needs Google Chrome and a Mac or Linux terminal.
