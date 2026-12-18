# Al Wahab Frozen — POS, costing & money app (Android)

Offline app for a frozen-food business that makes its own products and sells by delivery (household + bulk).
All data is stored on the phone (IndexedDB). Use **More → Backup** regularly.
Recipes and production are handled offline: each product just has a **cost per pack**, and **Stock → Add packs made** adds stock.

## What's inside
- `www/` — the whole app (plain HTML/JS, no build step). `logic.js` = business rules, `app.js` = screens.
- `test.js` — checks costing, stock, khata and report maths: `node test.js`
- `android/` — Capacitor 8 Android project that wraps `www/`.

## Updates (how the phone gets new versions)
Every push to `main` builds the APK and publishes it as a GitHub Release `build-N` (shown in the app as version 1.N) of this (public) repo.
The app checks the latest release when it opens and shows **Update available → Download & install**;
also More → Check for updates. Updates install over the old app and keep all data, because every
cloud build is signed with the same key, `ci/debug.keystore` (in this repo). Don't change or delete it:
a different key means the next build can't update the installed app (uninstall = data loss, restore from backup).

## If update checks fail (403 / blocked network)
The app tries, in order: your own proxy (Settings → Update server), `latest.json` on raw.githubusercontent.com,
the mirrors gh-proxy.com and ghproxy.net, jsDelivr, then the GitHub API. The update banner also offers mirror
download links. For your own proxy, upload `proxy/update.php` to any PHP host and paste its URL in Settings.

## Get the APK — option A: GitHub (no Android Studio needed)
1. Create a private GitHub repo and push this folder.
2. Open the repo → **Actions** → "Build APK" runs automatically (≈5 min).
3. Open the finished run → download **alwahab-apk** → unzip → copy `app-debug.apk` to the phone → install
   (allow "Install unknown apps").

## Option B: Android Studio on your PC
Needs Node 22+, JDK 21, Android Studio.
```
npm install
npx cap sync android
npx cap open android      # then Build → Build APK(s)
```

## After changing anything in www/
`npx cap sync android` then rebuild. Try changes in a browser first: open `www/index.html` via any local server
(e.g. `npx serve www`).

## First-time setup in the app
1. Money → ＋ Income → *Opening balance* for each wallet.
2. Stock → each product → Edit: retail price, bulk price, cost per pack (and a photo).
3. Stock → Add packs made, whenever you make a batch.
4. Settings: default delivery charge (Rs 50), target margin, overhead per pack.

## How money flows
- Order delivered → packs leave stock, the cost per pack is frozen on the order, payment goes to the wallet you pick,
  the rest goes to the customer's khata. Rider fee is booked as a "Delivery" expense.
- Riders' cash: deliver into **Rider cash (to settle)**, then Money → Transfer → Rider cash → Cash at day end.
- Raw material spending: Money → Expense → *Raw materials*. It's tracked as cash out but not subtracted from profit
  again, because each pack's cost already includes it.
- Net profit = sales − cost of packs delivered − expenses (rent, electricity, salaries, delivery…).
