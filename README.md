# Al Wahab Frozen — POS, costing & money app (Android)

Offline app for a frozen-food business that makes its own products and sells by delivery (household + bulk).
All data is stored on the phone (IndexedDB). Use **More → Backup** regularly.

## What's inside
- `www/` — the whole app (plain HTML/JS, no build step). `logic.js` = business rules, `app.js` = screens.
- `test.js` — checks costing, stock, khata and report maths: `node test.js`
- `android/` — Capacitor 8 Android project that wraps `www/`.

## Updates (how the phone gets new versions)
Every push to `main` builds the APK and publishes it as a GitHub Release `build-N` of this (public) repo.
The app checks the latest release when it opens and shows **Update available → Download & install**;
also More → Check for updates. Updates install over the old app and keep all data, because every
cloud build is signed with the same private key from the repo secrets `ALWAHAB_KEYSTORE` (base64 of the
keystore) and `ALWAHAB_KEY_PASS`. **Keep a copy of that keystore safe** — losing it means the next build
can't update the installed app (uninstall = data loss, restore from backup).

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
2. Stock → edit each material's real price (sample prices are placeholders).
3. More → Recipes → check every recipe's quantities and "packs per batch".
4. Stock → each product → set retail / bulk price; the costing card shows profit and margin.

## How money flows
- Order delivered → packs leave stock (oldest batch first), cost is frozen, payment goes to the wallet you pick,
  the rest goes to the customer's khata. Rider fee is booked as a "Delivery" expense.
- Riders' cash: deliver into **Rider cash (to settle)**, then Money → Transfer → Rider cash → Cash at day end.
- Material purchases update stock and the latest price (every recipe re-costs). They are stock, not expenses.
- Net profit = sales − material cost of packs delivered − expenses (rent, electricity, salaries, delivery…).
