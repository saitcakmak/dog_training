# Deployment & Setup Guide

## Testing Locally

Open directly in your browser:

```
open ~/dog_training/index.html
```

To simulate iPhone size, open Chrome DevTools (Cmd+Option+I) → click the device toggle icon → pick "iPhone 14 Pro".

---

## Deployment Options

### Option A: Vercel (Easiest — no path changes needed)

1. Push to GitHub:
   ```bash
   cd ~/dog_training
   git add -A
   git commit -m "Add latest fixes and icons"
   git remote add origin https://github.com/YOUR_USERNAME/dog-training.git
   git push -u origin main
   ```
2. Go to [vercel.com](https://vercel.com) → Sign up with GitHub
3. Click **"New Project"** → Import your `dog-training` repo
4. Click **Deploy** — done!
5. Your app will be at `https://dog-training-xyz.vercel.app`

### Option B: GitHub Pages (Free, but needs path tweaks)

1. Push to GitHub (same as above)
2. Go to repo **Settings** → **Pages** → Source: **main** branch, `/` root → **Save**
3. App will be at `https://YOUR_USERNAME.github.io/dog-training/`

**Path fix needed for GitHub Pages** — since it serves from `/dog-training/` subdirectory:
- In `manifest.json`: change `"start_url": "/"` → `"start_url": "/dog-training/"`
- In `sw.js`: prefix all ASSETS paths with `/dog-training`
- In `src/app.js`: change SW registration to `navigator.serviceWorker.register('/dog-training/sw.js')`

> **Note:** These path changes are NOT needed if you use Vercel.

---

## Setting Up Google Sheets Sync

### Step 1: Create a Google Sheet
1. Go to [sheets.google.com](https://sheets.google.com) → New spreadsheet
2. Name it whatever you like (e.g., "Dog Training Log")
3. Rename the first sheet tab to **Sessions**
4. Add these headers in Row 1:
   ```
   date | session_id | step_number | step_type | planned_duration_sec | actual_duration_sec | step_notes | session_rating | session_notes | warmup_mode | warmup_count
   ```

### Step 2: Add the Apps Script
1. In the sheet → **Extensions** → **Apps Script**
2. Delete any existing code
3. Copy the entire contents of `apps-script/Code.gs` from this project and paste it in
4. Click **Deploy** → **New Deployment**
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** (only you will know the URL)
5. Click **Deploy** → Copy the **Web App URL**

### Step 3: Connect the App
1. Open the app on your phone → **Settings** tab (gear icon)
2. Paste the Web App URL into the URL field
3. Click **Push to Sheet** to test the connection
4. The URL is stored in your phone's localStorage only — it never leaves your device

---

## Adding to iPhone Home Screen
1. Open the deployed URL in **Safari**
2. Tap the **Share** button (square with arrow)
3. Tap **Add to Home Screen**
4. Name it and tap **Add**

The app will launch in full-screen standalone mode (no Safari browser chrome).

---

## Summary Checklist

- [x] Icons generated and copied
- [x] Tested locally
- [x] Commit latest changes (`git add -A && git commit -m "Latest fixes"`)
- [x] Push to GitHub
- [x] Deploy via Vercel (easiest) or GitHub Pages
- [ ] Create Google Sheet + deploy Apps Script
- [ ] Paste Web App URL into app Settings on phone
- [ ] Add to iPhone Home Screen via Safari
