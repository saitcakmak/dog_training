# Separation Anxiety Trainer — Status

> The [README](../README.md) is the current setup/usage guide. This file is
> a short status snapshot for maintainers.

## Shipped
- PWA shell (manifest, service worker, icons), dark UI, iOS safe areas
- Dashboard, session setup (warm-ups increasing/randomized, goal stepper +
  minutes:seconds override), timer with overtime, session complete with
  3-point rating, progress chart, history + add past session, settings
- localStorage-first data layer with sync queue; optional Google Sheets
  sync via per-user Apps Script Web App (upsert by session ID + deletions,
  multi-device merge)
- Deployed on Vercel: https://dog-training-xi.vercel.app
- Node test suite for core logic: `node tests/run-tests.js`

## Known limitations (deliberate or pending decisions)
- Same-day ordering relies on time-ordered session IDs (UUIDv7); sessions
  recorded before that change have random IDs, so their same-day order is
  approximate. Backfilled sessions order by entry order within a day.
- Warm-ups are goal-independent and can exceed a very short goal
- No abort/persistence for an in-progress session
- No audio alert (vibration only, unsupported on iPhone web)
- Web App URL is the only sync credential; keep it private
