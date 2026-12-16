# 🐾 Separation Anxiety Trainer

A phone-friendly timer and tracker for dog separation-anxiety training
(in the style of Julie Naismith's *Be Right Back* method). Each session is a
few short "warm-up" departures followed by one longer "goal" absence. The app
times each step, records how it went, suggests the next goal duration, and
charts progress over time.

**👉 Use it here: https://dog-training-xi.vercel.app**

- **Your data:** stored on your phone, and (once you do the optional setup in
  Part 2) synced to *your own* Google Sheet. Nobody else sees it.
- **Cost / accounts:** free. No account needed to use the app itself; a Google
  account is only needed for the optional Sheets sync/backup.
- **Just want to run your own copy?** See
  [Deploying your own copy](#deploying-your-own-copy) at the bottom.

---

## Part 1 — Install the app (2 minutes)

The app is a web app that installs to your home screen like a normal app.

**iPhone (use Safari — this only works from Safari):**
1. Open https://dog-training-xi.vercel.app in Safari.
2. Tap the **Share** button (square with an arrow).
3. Tap **Add to Home Screen**, then **Add**.

**Android (Chrome):**
1. Open https://dog-training-xi.vercel.app in Chrome.
2. Tap the **⋮** menu → **Add to Home screen** (or **Install app** if offered).

You can also just use it in the browser without installing. After the first
load it works offline; sessions recorded offline sync later (Part 2).

> **First-run tip:** the app suggests a 30-second goal for your first session.
> If that is already too long for your dog, lower it on the setup screen
> (Part 3) — starting well under your dog's threshold is the whole point.

---

## Part 2 — Google Sheets sync setup (optional, ~10 minutes, one time)

Skip this if you only ever use one phone and don't want a backup. Do it if you
want your history backed up, visible in a spreadsheet, or shared across your
phone/tablet/computer. You'll create your own spreadsheet and a small script
that lets the app read/write it. You only do this once; then you paste one URL
into the app on each device.

### Step 1: Create the spreadsheet
1. Go to https://sheets.google.com and create a **new, blank spreadsheet**.
   Name it anything, e.g. "Dog Training Log".
2. Rename the first sheet tab (bottom-left, probably "Sheet1") to **Sessions**
   — exactly that, capital S.
3. Leave it empty. The script creates the column headers itself on first sync.
   (For reference, they are: `date`, `session_id`,
   `goal_planned_duration_sec`, `goal_actual_duration_sec`, `rating`,
   `session_notes`, `warmup_mode`, `warmup_count` — one row per session.)

⚠️ Use a fresh spreadsheet for this, and don't put other data in the
**Sessions** tab: if that tab already has data but its first row doesn't
match the expected headers, sync will stop with an error rather than change
anything — the script never clears a tab that contains data.

### Step 2: Add the Apps Script
1. In your spreadsheet, click **Extensions → Apps Script**. A code editor opens
   in a new tab.
2. Delete whatever code is already there (usually a stub `myFunction`).
3. Open [`apps-script/Code.gs`](apps-script/Code.gs) in this repo, copy its
   entire contents, and paste them into the editor. Don't change anything —
   in particular, the sheet tab must be named `Sessions` and the headers must
   match.
4. Click the **Save** (disk) icon. If asked for a project name, anything works,
   e.g. "SA Trainer Backend".

### Step 3: Deploy it as a Web App
1. Click **Deploy → New deployment**.
2. Click the gear icon next to "Select type" and choose **Web app**.
3. Set:
   - **Description:** anything, e.g. "SA Trainer sync"
   - **Execute as:** **Me** (your email)
   - **Who has access:** **Anyone**
4. Click **Deploy**.
5. Google will ask you to authorize. Choose your account. You'll likely see a
   warning that the app isn't verified — that's expected, because it's your own
   script. Click **Advanced → Go to [your project name] (unsafe)**, then
   **Allow**. This grants your script permission to write to your spreadsheet.
6. Copy the **Web App URL** shown at the end. It looks like
   `https://script.google.com/macros/s/AKfyc.../exec`.
   It must end in **/exec** (not /dev).

🔒 Treat this URL like a password: anyone who has it can read and write your
training log. Don't post it publicly. (This is also why "Anyone" access is
needed — the app has no Google login of its own, so the secret URL *is* the
credential.)

### Step 4: Connect the app
1. Open the Separation Anxiety Trainer app → **Settings** (bottom-right).
2. Paste the Web App URL into **Apps Script Web App URL**.
3. The URL saves as you paste/type it. Double-check it ends in **/exec**.
4. Tap **Validate**. It pushes any queued changes, then pulls from the
   sheet. You should see "✓ Connection works. Push: Nothing to sync. Pull:
   Loaded & merged 0 session(s)." That confirms both directions work.
5. Do a real session (Part 3) and save it, then check your spreadsheet: a row
   should appear in the **Sessions** tab. (Saving a session pushes to the
   sheet automatically.)

### Using more than one device
Repeat Step 4 on each phone/tablet/computer with the **same** Web App URL.
The app automatically pulls the latest history when you open it or bring it
back to the foreground, and pushes when you save or delete a session. You can
also sync manually any time in **Settings → Push to Sheet / Pull from
Sheet**, or tap **Validate** there to test the connection with a push+pull.
Note: preferences like Vibration and Wake Lock are per-device and don't sync.

### What is (and isn't) stored in the sheet
One row per session: date, goal planned/actual duration, your rating, session
notes, and warm-up mode/count. The individual warm-up step times are only kept
on the device where you ran the session — after syncing to another device,
history there shows just the goal step.

---

## Part 3 — Running a training session

### Home screen
Shows the **suggested next goal duration**, your session count, and last
session date. The suggestion comes from your last session's actual goal time
and rating:

| Last rating | Next suggestion |
|---|---|
| Amazing | +10% |
| Good | +5% |
| Too Hard | −10% |

Tap **Start Training** to set up a session, or **+ Add Past Session** to log
one you already did (see Part 4).

### Session Setup
- **Warm-up Steps — Count:** 0–10 short departures before the goal (default 4).
- **Warm-up mode:**
  - *Increasing* — warm-ups grow gradually toward the goal.
  - *Randomized* — warm-ups are random durations in random order.
  Either way warm-ups scale with the goal — between ~5% and ~50% of it, so
  they're always easy wins below the goal — and never exceed 30s by default,
  no matter how long the goal gets. For example a 10s goal gets ~1/2/3/4s
  warm-ups, a 30s goal ~2/4/6/9s, and a 5-minute goal ~17/20/23/26s. You can
  always tap **Edit** on any step in the plan preview to set it longer.
- **Goal Duration:** the main absence. It starts at the suggested duration.
  Adjust with − / + (steps of 5s under a minute, 15s at a minute or more),
  or **type minutes:seconds to override it directly** — handy once goals get
  long. Minimum 5s.
- **Plan Preview:** the full step list. Tap **Edit** on any step to set its
  exact duration (minutes:seconds), or **🔄 Regenerate Warm-ups** for a new
  set. Editing the goal step there also updates the Goal Duration above.
- Tap **Begin Session** when ready. (Your warm-up count/mode are remembered
  for next time.)

### Timer screen (one step at a time)
The app does **not** advance on its own — you control each departure, and
there's no enforced rest timer between steps, so take whatever break your
training plan calls for.

1. Get ready to step out, then tap **Start** as you leave.
2. The ring counts down to the target, then keeps counting **up** as
   "Overtime" (+0:05, +0:06, …) if you stay out longer.
3. When you come back in, tap **Finish Step**. If you finish *before* the
   target, it asks you to tap again to confirm (so a stray tap doesn't end a
   step). If you're in overtime, one tap finishes it. The actual time you were
   out — including overtime — is what gets recorded.
4. Tap **Next Step →** and repeat for each warm-up, then the goal step.
   The step list at the bottom shows where you are.
5. After the goal step, tap **Complete Session**.

Other controls: **Pause / Resume** if you need to interrupt a step (paused time
doesn't count). In **Settings** you can toggle **Wake Lock** (keeps the screen
on during the timer — recommended) and **Vibration** (buzzes when the target
is reached; note iPhones don't support web vibration, and there's no sound
alert, so keep an eye on the screen near the target time).

### Session Complete
- Check the **Steps Summary** (actual / planned for each step).
- Rate **How did it go?** — **Too Hard / Good / Amazing**. A rating is
  required to save: it drives the next session's suggested goal (table
  above). (Rating stays optional in **Add Past Session**, where you may not
  remember how a backfilled session went.)
- Add **Session Notes** — anything you observed (settled quickly, whined at
  2 minutes, etc.).
- Tap **Save Session**. It's stored on the device immediately and pushed to
  your Google Sheet automatically if sync is set up.
- **Discard Session** (tap twice to confirm) throws the session away without
  saving.

---

## Part 4 — History, progress, and logging past sessions

- **Progress** (bottom nav): chart of your goal duration over time (the
  longest goal per day), plus session count, latest, and best.
- **History**: every session, newest first. Tap one to see its rating, goal
  duration, steps, and notes — or to **Delete Session** (tap twice to
  confirm; deletions sync to the sheet automatically).
- **+ Add Past Session** (Home or History): log a session done without the
  app — date, goal duration (minutes + seconds), rating, notes. If you're
  backfilling several sessions from the same day, enter them oldest first so
  their order (and the next-goal suggestion) comes out right.
  Past sessions sync to your sheet automatically, like regular sessions.

---

## Part 5 — Troubleshooting

- **"Nothing to sync" when I tap Push** — that's normal, not an error: it
  means everything is already synced. To test the connection, tap
  **Validate** instead (it does a push and a pull and reports both).
- **Pull/Push fails ("Fetch failed" / "Sync failed")** — check, in order:
  1. The URL in Settings ends in **/exec** and has no spaces or line breaks.
     Re-paste it — it saves as you type.
  2. The deployment is **Execute as: Me** and **Who has access: Anyone**
     (Apps Script editor → Deploy → Manage deployments).
  3. You completed the authorization step (Step 3.5). If unsure, deploy again
     and authorize.
- **I edited the script but nothing changed** — Apps Script serves the
  deployed version, not your latest edit. Go to **Deploy → Manage deployments
  → ✏️ Edit → Version: New version → Deploy**. The URL stays the same.
- **Sessions don't appear on my other device** — make sure both devices have
  the *same* Web App URL in Settings, then tap **Pull from Sheet** on the
  device that's behind. Sessions recorded offline push automatically when
  the app is reopened or connectivity returns; Settings shows how many
  changes are still waiting to push.
- **"Pull stopped: the sheet returned no sessions…"** — a safety guard: the
  sheet at that URL is empty (wrong spreadsheet, renamed `Sessions` tab, or
  a fresh setup), and pulling would have deleted this device's history.
  Check the URL; if the sheet really is the right one and you want this
  device's sessions in it, tap **Push to Sheet** first.
- **The app looks stale / won't update** — close it fully and reopen; if that
  fails, remove it from the home screen and re-add it. Your synced history is
  safe in the sheet and will pull back down. (Unsynced local sessions would be
  lost, so Push first if you can.)
- **I cleared my browser data and my history is gone** — history lives in the
  browser's local storage on that device. If Sheets sync was set up, just
  re-enter the Web App URL in Settings and Pull. If not, it's unrecoverable —
  another reason to do Part 2.

---

---

## Deploying your own copy

The app is a static site — vanilla HTML/CSS/JS, no build step, no
dependencies to install, and no external requests at runtime (Chart.js is
vendored in `vendor/`, fonts are system fonts). Any static host works:

- **Vercel:** fork/clone this repo, import it at
  [vercel.com](https://vercel.com) → **New Project**, and deploy with the
  default settings. No build command or output directory needed.
- **GitHub Pages:** works, but the app uses absolute paths (`/sw.js`,
  `"start_url": "/"`), so it needs to be served from the root of a domain —
  a project page under `/<repo-name>/` will break the service worker and PWA
  install unless you adjust those paths.
- **Locally:** serve the folder with any static server, e.g.
  `python3 -m http.server`, and open it in a browser. (Opening `index.html`
  as a `file://` URL mostly works, but the service worker won't register.)

Each person using a deployment sets up their own Google Sheet + Apps Script
(Part 2 above) — the app itself holds no shared data or credentials.

## Project structure

```
index.html          App shell, PWA meta tags, bottom nav
index.css           Design system (dark mode, iOS-safe areas)
manifest.json       PWA manifest (standalone install)
sw.js               Service worker (offline caching, network-first)
icons/              PWA icons (192px + 512px)
vendor/             Chart.js 4.4.7 (vendored, MIT) + its license
src/
  app.js            Router, nav, service worker registration, auto-pull
  screens.js        All screens & modals (dashboard, setup, timer, …)
  session.js        Session state machine, warm-up generation
  timer.js          Countdown engine, Wake Lock, vibration alert
  settings.js       localStorage settings, next-goal suggestion logic
  sheets.js         localStorage data layer + Google Sheets sync queue
  chart-view.js     Chart.js progress chart
  history.js        Date/duration/rating formatting
apps-script/
  Code.gs           Google Apps Script backend (paste into your sheet)
docs/               Design plan and implementation notes
```

## Tests

Core logic (warm-ups, suggestion math, sync queue/merge) has a dependency-free
Node test suite, and there's a UI smoke test that serves the app locally and
clicks through the main flows with external requests blocked:

```bash
node tests/run-tests.js
npm install --no-save jsdom && node tests/ui-test.js
```

## How sync works (for the curious)

- Sessions are stored in `localStorage` on the device first — the app is
  fully usable offline. Saves/deletes are queued and pushed to the Apps
  Script Web App when online; the app pulls and merges on open and when
  brought back to the foreground.
- The sheet holds one row per session (`date`, `session_id`,
  `goal_planned_duration_sec`, `goal_actual_duration_sec`, `rating`,
  `session_notes`, `warmup_mode`, `warmup_count`). Sync is upsert-by-
  `session_id` plus a deletion list, so multiple devices converge without
  duplicates.
- The Web App URL is the only credential: the script is deployed
  "Execute as: Me / Anyone with the link", so keep your URL private.
