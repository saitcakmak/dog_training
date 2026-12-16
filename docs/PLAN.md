# SA Trainer — Design Notes

> Historical design doc, kept for context. The [README](../README.md) is the
> current source of truth for setup and behavior.

## Overview
A personal-use phone PWA for dog separation anxiety training, inspired by
Julie Naismith's Be Right Back methodology. Uses Google Sheets as an optional
backend via Apps Script; fully usable offline with localStorage only.

## Architecture
- **Frontend**: Vanilla HTML/CSS/JS (no build tools)
- **Backend**: Google Sheets + Apps Script proxy (optional, per-user)
- **Charting**: Chart.js 4.4.7, vendored in `vendor/` (no CDN)
- **Hosting**: Vercel (any static host at a domain root)
- **Offline**: Service worker + localStorage, sync queue for Sheets

## Screens
1. **Dashboard** — Suggested goal duration, stats, start button
2. **Session Setup** — Warm-up count/mode, goal duration (stepper or
   minutes:seconds override), plan preview
3. **Training Timer** — Countdown ring, overtime count-up, step overview
4. **Session Complete** — Summary, 3-point rating, notes, save
5. **Progress Chart** — Longest goal duration per day (Chart.js line chart)
6. **History** — Past sessions, add historical data, delete
7. **Settings** — Sheets URL + sync, vibration/wake lock toggles, guide link

## Key decisions
- Warm-ups are short fixed durations (increasing ~1–30s or randomized 1–20s),
  independent of goal duration
- Goal suggestion from last session's actual goal time and rating
  (Amazing +10%, Good +5%, Too Hard −10%)
- Manual step advancement; timer counts into overtime instead of
  auto-finishing, actual time (incl. overtime) is recorded
- No audio alert and no per-step notes (both removed deliberately);
  vibration alert where the platform supports it
- Sheet stores one row per session (goal step only); warm-up detail stays
  on the device that ran the session
