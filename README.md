# 🐾 Separation Anxiety Trainer

A phone-friendly timer and tracker for dog separation-anxiety training (in the
style of Julie Naismith's *Be Right Back* method). Each session is a few short
"warm-up" departures followed by one longer "goal" absence. The app times each
step, records how it went, suggests the next goal, and charts progress.

**👉 Use it here: https://dog-training-xi.vercel.app**

Free, no account needed. Your data stays on your phone, and — with the
optional setup in Part 2 — syncs to *your own* Google Sheet. Nobody else
sees it.

---

## Part 1 — Install (2 minutes)

**iPhone (Safari only):** open the link in Safari → **Share** → **Add to Home
Screen** → **Add**.

**Android (Chrome):** open the link → **⋮** menu → **Add to Home screen**
(or **Install app**).

Installing is optional — it also works in the browser, and offline after the
first load. First session suggestion is 30s; if that's already too long for
your dog, lower it in setup (Part 3). Starting well under threshold is the
whole point.

---

## Part 2 — Google Sheets sync (optional, ~10 minutes, one time)

Skip this if you only use one phone and don't want a backup. Do it for backup,
a spreadsheet view of your log, or sharing history across devices. You create
your own spreadsheet plus a small script, then paste one URL into the app on
each device.

**Step 1 — Spreadsheet.** At https://sheets.google.com create a new blank
spreadsheet (name it anything, e.g. "Dog Training Log"). Rename the first tab
to **Sessions** (exactly that) and leave it empty — the script creates the
headers on first sync. Don't put other data in that tab.

**Step 2 — Script.** In the spreadsheet: **Extensions → Apps Script**. Delete
the stub code, paste in the entire contents of
[`apps-script/Code.gs`](apps-script/Code.gs) unchanged, and save (disk icon).

**Step 3 — Deploy.** **Deploy → New deployment** → gear icon → **Web app**.
Set **Execute as: Me** and **Who has access: Anyone**, then **Deploy**.
Authorize when asked: choose your account, then **Advanced → Go to [project
name] (unsafe) → Allow** (the "unverified" warning is expected — it's your
own script). Copy the **Web App URL**; it must end in **/exec**, not /dev.

🔒 Treat that URL like a password — anyone with it can read/write your log.
"Anyone" access is needed because the app has no Google login; the secret URL
*is* the credential.

**Step 4 — Connect.** In the app: **Settings** → paste the URL (it saves as
you paste) → tap **Validate**. You should see "✓ Connection works…" with a
push and pull result. Then save a real session and check a row appears in
your sheet.

**More devices:** repeat Step 4 with the same URL. Sync is automatic — the
app pulls on open/foreground and pushes on save/delete — with manual
**Push / Pull / Validate** in Settings. The sheet holds one row per session
(date, goal planned/actual, rating, notes, warm-up mode/count); warm-up step
times stay on the device that ran the session.

---

## Part 3 — Running a session

The home screen shows the **suggested next goal**, from your last session's
actual goal time and rating:

| Last rating | Next suggestion |
|---|---|
| Amazing | +10% |
| Good | +5% |
| Too Hard | −10% |

**Setup** (tap **Start Training**):
- **Warm-ups:** 0–10 short departures before the goal (default 4),
  *Increasing* or *Randomized*. They scale with the goal (between ~5% and
  ~50% of it, max 30s by default) so they're always easy wins — a 30s goal
  gets ~2/4/6/9s warm-ups. Tap **Edit** on any step in the plan preview to
  override it, or **🔄 Regenerate** for a new set.
- **Goal Duration:** starts at the suggestion; adjust with −/+ or type
  minutes:seconds directly. Minimum 5s.

**Timer** (one step at a time; the app never advances on its own):
1. Tap **Start** as you step out. The ring counts down, then counts up as
   "Overtime" if you stay out longer.
2. Back in, tap **Finish Step** (tap again to confirm if you're early). The
   actual time out, including overtime, is what's recorded.
3. **Next Step →** through the warm-ups and goal, then **Complete Session**.

**Pause/Resume** interrupts a step without counting the paused time. In
Settings, **Wake Lock** keeps the screen on (recommended) and **Vibration**
buzzes at the target — note iPhones don't support web vibration and there's
no sound alert, so watch the screen near the target on iPhone.

**Complete:** check the steps summary, rate **Too Hard / Good / Amazing**
(required to save — it drives the next suggestion), add notes, **Save
Session**. Or **Discard Session** (tap twice) to throw it away.

---

## Part 4 — History, progress, past sessions

- **Progress:** chart of actual goal duration over time (longest per day),
  plus session count, latest, and best.
- **History:** every session, newest first; tap for detail or **Delete**
  (tap twice; deletions sync).
- **+ Add Past Session:** log a session done without the app — date, goal
  duration, rating (optional here), notes. Backfilling several from one day?
  Enter them oldest first so ordering and the suggestion come out right.

---

## Troubleshooting

- **Validate/Push/Pull fails** — check: URL ends in **/exec** with no spaces
  (re-paste it); deployment is **Execute as: Me / Anyone**; you completed
  authorization. "Nothing to sync" on Push is normal — use **Validate** to
  test the connection.
- **Edited the script but nothing changed** — Apps Script serves the deployed
  version: **Deploy → Manage deployments → ✏️ → New version → Deploy**. URL
  stays the same.
- **Sessions missing on another device** — same URL on both, then **Pull**
  on the one that's behind. Settings shows changes still waiting to push.
- **"Pull stopped: the sheet returned no sessions…"** — safety guard: that
  URL's sheet is empty (wrong sheet or renamed tab) and pulling would erase
  local history. Fix the URL, or **Push** first if the sheet is right.
- **App looks stale** — close fully and reopen, or remove/re-add to home
  screen. Synced history pulls back down; push first if you have unsynced
  sessions. Likewise, clearing browser data erases local history — with sync
  set up, re-enter the URL and Pull to recover.

---

## Deploying your own copy

Static site — vanilla HTML/CSS/JS, no build step, no external requests at
runtime (Chart.js is vendored in `vendor/`; system fonts). Deploy the repo
as-is on Vercel or any static host at a domain root (absolute paths mean a
subpath deploy breaks the service worker). Locally: `python3 -m http.server`.
Each user sets up their own Sheet + script (Part 2); the app holds no shared
data or credentials. MIT licensed — see [LICENSE](LICENSE).

Tests (Node; UI test needs jsdom, clicks through main flows locally):

```bash
node tests/run-tests.js
npm install --no-save jsdom && node tests/ui-test.js
```

Sync internals: sessions save to `localStorage` first (fully usable offline),
queue, and push to the Apps Script when online; pulls merge by `session_id`
(upsert + deletion list), so devices converge without duplicates. Sheet
columns: `date`, `session_id`, `goal_planned_duration_sec`,
`goal_actual_duration_sec`, `rating`, `session_notes`, `warmup_mode`,
`warmup_count`.
