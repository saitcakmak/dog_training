# SA Trainer — Implementation Plan

## Overview
A personal-use iPhone PWA for dog separation anxiety training, inspired by Julie Naismith's Be Right Back methodology. Uses Google Sheets as a backend via Apps Script.

## Architecture
- **Frontend**: Vanilla HTML/CSS/JS (no build tools)
- **Backend**: Google Sheets + Apps Script proxy
- **Charting**: Chart.js (CDN)
- **Hosting**: GitHub Pages or any static host
- **Offline**: Service worker + localStorage

## File Structure
```
dog_training/
├── index.html          # App shell, PWA meta tags
├── index.css           # Design system (dark mode, iOS-safe)
├── manifest.json       # PWA manifest
├── sw.js               # Service worker
├── icons/              # PWA icons
├── src/
│   ├── app.js          # Router & init
│   ├── settings.js     # localStorage settings persistence
│   ├── timer.js        # Countdown engine + Wake Lock + audio
│   ├── session.js      # Session state machine + warm-up generation
│   ├── sheets.js       # Google Sheets sync layer
│   ├── chart-view.js   # Chart.js progress chart
│   ├── history.js      # History formatting utilities
│   └── screens.js      # All screen renderers & modals
├── apps-script/
│   └── Code.gs         # Google Apps Script backend
└── docs/
    ├── PLAN.md          # This file
    └── STATUS.md        # Implementation status tracker
```

## Screens
1. **Dashboard** — Suggested goal duration, stats, start button
2. **Session Setup** — Warm-up count/mode, goal duration, plan preview
3. **Training Timer** — Countdown ring, step progress, notes input
4. **Session Complete** — Summary, 1-5 rating, notes, save
5. **Progress Chart** — Goal duration over time (Chart.js line chart)
6. **History** — Past sessions list, add historical data
7. **Settings** — Sheets URL, audio/vibration/wake lock toggles

## Key Features
- Auto-generated warm-ups (increasing or randomized mode)
- Goal duration auto-suggestion based on last rating (5→+10%, 4→+5%, 3→same, 2→-10%, 1→-25%)
- Settings remembered across sessions
- Manual step advancement (no auto rest timer)
- Offline-first with sync queue for Google Sheets
- 1-5 rating scale + free-text notes per step and session
