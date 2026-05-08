# Deployment & Setup Guide

## Can I deploy on Google Sites?

**No, unfortunately.** Google Sites is a drag-and-drop website builder, not a static file host. It has three deal-breakers for a PWA:

1. **No root file access** — PWAs require `manifest.json` and `sw.js` at the root. Google Sites doesn't give you server root access.
2. **Sandboxed embeds** — Custom HTML is placed in an `iframe`, which isolates it from browser APIs (service workers, Wake Lock, etc.)
3. **No header control** — You can't set the `<head>` meta tags needed for iOS standalone mode.

## Recommended: GitHub Pages (Free)

GitHub Pages is the simplest option — free, already integrated with your Git repo, and gives you full control over all files.

### Step 1: Push to GitHub

```bash
cd ~/dog_training
git add -A
git commit -m "Initial commit: Separation Anxiety Trainer PWA"
git remote add origin https://github.com/YOUR_USERNAME/dog-training.git
git push -u origin main
```

### Step 2: Enable GitHub Pages

1. Go to your repo on GitHub → **Settings** → **Pages**
2. Under "Source", select **Deploy from a branch**
3. Choose **main** branch, root `/` folder
4. Click **Save**
5. Your app will be live at: `https://YOUR_USERNAME.github.io/dog-training/`

### Step 3: Fix the base paths

Since GitHub Pages serves from a subdirectory (`/dog-training/`), you need to update a few paths:

**manifest.json** — change `start_url`:
```json
"start_url": "/dog-training/"
```

**sw.js** — update the `ASSETS` array to include the subdirectory prefix:
```js
const ASSETS = [
  '/dog-training/',
  '/dog-training/index.html',
  '/dog-training/index.css',
  // ... etc
];
```

**index.html** — update the service worker registration scope (in `src/app.js`):
```js
navigator.serviceWorker.register('/dog-training/sw.js', { scope: '/dog-training/' });
```

> **Tip:** If you want to avoid path issues entirely, you can use a custom domain (see GitHub Pages docs) or deploy to Vercel/Netlify where the app is at the root.

---

## Alternative: Vercel (Free, Zero Config)

If you want to avoid path issues:

1. Go to [vercel.com](https://vercel.com) → Sign up with GitHub
2. Click **"New Project"** → Import your `dog-training` repo
3. Click **Deploy** — that's it. No config needed.
4. Your app will be at a URL like `https://dog-training-xyz.vercel.app`
5. No path changes needed since the app is served from root `/`

---

## Setting Up Google Sheets Sync

### Step 1: Create a Google Sheet

1. Go to [sheets.google.com](https://sheets.google.com) → Create a new spreadsheet
2. Name it "SA Training Log" (or whatever you prefer)
3. Create a sheet tab named **"Sessions"** with these headers in Row 1:

```
date | session_id | step_number | step_type | planned_duration_sec | actual_duration_sec | step_notes | session_rating | session_notes | warmup_mode | warmup_count
```

### Step 2: Deploy the Apps Script

1. In your Google Sheet → **Extensions** → **Apps Script**
2. Delete any existing code in `Code.gs`
3. Copy the contents of `apps-script/Code.gs` from this project and paste it in
4. Click **Deploy** → **New Deployment**
5. Type: **Web app**
6. Execute as: **Me**
7. Who has access: **Anyone** (this is fine since only you know the URL)
8. Click **Deploy**
9. **Copy the Web App URL** (it looks like `https://script.google.com/macros/s/.../exec`)

### Step 3: Connect the App

1. Open the Separation Anxiety Trainer app
2. Go to **Settings** (gear icon in bottom nav)
3. Paste the Web App URL into the **"Apps Script Web App URL"** field
4. Click **Push to Sheet** to test the connection

---

## Adding to iPhone Home Screen

1. Open the deployed app URL in **Safari** on your iPhone
2. Tap the **Share** button (square with arrow)
3. Scroll down and tap **"Add to Home Screen"**
4. Name it "SA Trainer" (or keep the default)
5. Tap **Add**

The app will now launch in standalone mode (no Safari chrome), looking like a native app.

---

## Generating PWA Icons

You'll need two icon files in the `icons/` directory:
- `icon-192.png` (192×192 pixels)
- `icon-512.png` (512×512 pixels)

Options:
- Use any image editor to create a simple paw print or dog icon
- Use an online PWA icon generator like [realfavicongenerator.net](https://realfavicongenerator.net)
- Ask me to generate icons for you using the image generation tool

---

## Quick Reference: File Structure

```
dog_training/
├── index.html          ← Open this to test locally
├── index.css
├── manifest.json
├── sw.js
├── icons/              ← Need to add icon-192.png and icon-512.png
│   └── (empty)
├── src/
│   ├── app.js
│   ├── settings.js
│   ├── timer.js
│   ├── session.js
│   ├── sheets.js
│   ├── chart-view.js
│   ├── history.js
│   └── screens.js
├── apps-script/
│   └── Code.gs         ← Copy this into Google Sheets Apps Script
└── docs/
    ├── PLAN.md
    ├── STATUS.md
    └── NEXT_STEPS.md   ← This file
```
