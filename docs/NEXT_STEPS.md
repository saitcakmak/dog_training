# Deployment & Setup

The canonical setup and usage instructions now live in the
[README](../README.md) — install, Google Sheets sync, running sessions,
troubleshooting, and deploying your own copy. This file only keeps
maintainer notes that don't belong there.

## Maintainer notes

- **Hosting:** Vercel, deployed from this repo's `main` branch. The app uses
  absolute paths (`/sw.js`, `"start_url": "/"`), so it must be served from a
  domain root; a GitHub Pages project subpath would break the service worker
  and PWA install without path changes.
- **Apps Script changes** (`apps-script/Code.gs`) only take effect for a
  given spreadsheet after redeploying a new Web App version
  (Deploy → Manage deployments → Edit → Version: New version). The Web App
  URL stays the same. Each user has their own copy, so script fixes don't
  propagate automatically.
- **Sheet schema (current):** one row per session —
  `date | session_id | goal_planned_duration_sec | goal_actual_duration_sec | rating | session_notes | warmup_mode | warmup_count`.
  Ratings are `too_hard` / `good` / `amazing` (legacy numeric 1–5 values are
  still understood by the client).
- **Tests:** `node tests/run-tests.js` (no dependencies).
- **Service worker:** bump `CACHE_NAME` in `sw.js` when changing cached
  assets so installed clients pick up the new shell promptly.
