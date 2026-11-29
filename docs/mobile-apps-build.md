# Publishing the ArtRestOS apps to test environments

| App | Folder | iOS bundle ID / Android package | Where testers get it |
|---|---|---|---|
| **ArtRestOS Staff** (waiter/POS, host, kitchen display) | `staffmobileapp/` | `am.artrestos.staff` | TestFlight · Android APK or Play internal testing |
| **ArtRestOS** (guest app) | `customermobileapp/` | `am.artrestos.app` | TestFlight · Android APK or Play internal testing |
| **ArtRestOS Missed Calls** (host phone companion) | `mobile-reservation/android-missed-call-sync/` | `am.artrestos.missedcalls` | Android APK only |
| Web apps (admin, POS, KDS, QR menu, website, platform admin) | `admin/`, `pos/`, … | — | Test server via the `deploy-web` workflow |

Builds run on Expo's cloud build service (**EAS**). You don't need a Mac or Android Studio.
Icons, splash screens and in-app logos come from `ArtRestOS-logo-kit/`
(staff + missed-calls apps use the dark variant on Ink `#23201A`; the guest app uses Terracotta `#BE4D2B`).

---

## Part A — one-time setup (about 30 minutes)

### A1. Accounts you need
- **Expo account** (free): https://expo.dev/signup — this owns the builds.
- **Apple Developer Program** membership ($99/year) on the Apple ID that will publish.
- **Google Play Console** account ($25 once) — only if you want the Play internal testing track.
  For quick Android testing, APK links (Part C, option 1) need no Play account.

### A2. Install the build tool and sign in
On your PC (PowerShell or terminal), from the repo root:
```bash
npm install -g eas-cli
eas login              # your Expo account
eas whoami             # check
```

### A3. Install each app's packages and link it to EAS
```bash
cd staffmobileapp
npm install
eas init               # answer "Yes" to create the project "artrestos-staff"

cd ../customermobileapp
npm install
eas init               # creates "artrestos"

cd ../mobile-reservation/android-missed-call-sync
npm install
eas init               # creates "artrestos-missed-calls" (writes the ID into app.json itself)
```
The staff and guest apps use `app.config.ts`, so `eas init` prints a **project ID** instead of
writing it. Save it for each app (run inside that app's folder):
```bash
eas env:create --name EAS_PROJECT_ID --value <the-printed-id> --environment production --environment preview --visibility plaintext
```

### A4. Server address (already set)
- Both apps are built against the global API **`https://api.artrestos.am`** — it's preset in
  `build.base.env.EXPO_PUBLIC_API_BASE_URL` of `staffmobileapp/eas.json` and `customermobileapp/eas.json`.
  The domain must be live first (see `docs/artrestos-domain.md`).
- Staff app: a manager can still change the address on the device (e.g. a hub's LAN URL `http://<hub-ip>/api`).
- Guest app, optional in the same block: the three `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` values (left blank, the
  Google button is hidden; phone and Apple sign-in still work).
- Table QR codes are now `https://{slug}.artrestos.am/qr-menu?qr=<table>`; the guest app's scanner reads the
  restaurant from the subdomain (old `/res/m/<slug>` codes still scan).
- Mobile app changes never deploy to the server: `deploy-web` ignores pushes that only touch
  `staffmobileapp/`, `customermobileapp/`, `mobile-reservation/`.

### A5. Create the app records in App Store Connect
https://appstoreconnect.apple.com → **Apps** → **+** → **New App**:

| Field | Staff app | Guest app |
|---|---|---|
| Platform | iOS | iOS |
| Name | ArtRestOS Staff | ArtRestOS |
| Primary language | English (or Armenian) | same |
| Bundle ID | `am.artrestos.staff` | `am.artrestos.app` |
| SKU | `artrestos-staff` | `artrestos-app` |

If the bundle ID isn't in the dropdown yet, do the first iOS build (B1) — EAS registers it — then
come back and create the record.

---

## Part B — iPhone / iPad → TestFlight

### B1. Build and upload
```bash
cd staffmobileapp
eas build --platform ios --profile production --auto-submit
```
The first time, EAS asks you to:
1. **Sign in with your Apple ID** (and enter the 2-factor code) — type this yourself in the terminal.
2. **Select the team**, then answer **Yes** to "Generate a new Apple Distribution Certificate" and
   "Generate a new Provisioning Profile".
3. For upload, let EAS **create an App Store Connect API key** (recommended) when it asks.

The build takes about 15–25 minutes in the cloud; `--auto-submit` then uploads it to App Store Connect.
You can close the terminal — progress is on https://expo.dev → your project → Builds / Submissions.

Repeat for the guest app:
```bash
cd ../customermobileapp
eas build --platform ios --profile production --auto-submit
```

### B2. Release it to testers
1. App Store Connect → your app → **TestFlight**. Wait until the build shows **Ready to Submit /
   Ready to Test** (Apple processes it for 5–30 min).
2. If asked about **Export Compliance**, it is already declared in the app ("No" non-exempt encryption).
3. **Internal testing** (up to 100 people in your App Store Connect team, no review):
   **Internal Testing → +** → create a group (e.g. "Restaurant team") → add testers → enable the build.
4. **External testing** (anyone by email or public link, needs a short Beta App Review, ~1 day):
   **External Testing → +** → add a group → add the build → fill "What to Test" and a contact email →
   **Submit for Review**. After approval, turn on the **Public Link** if you want to share a link.
5. Testers install **TestFlight** from the App Store, accept the invite, and tap **Install**.

---

## Part C — Android

### Option 1 — APK links (fastest, no Play Console)
```bash
cd staffmobileapp
eas build --platform android --profile preview

cd ../customermobileapp
eas build --platform android --profile preview

cd ../mobile-reservation/android-missed-call-sync
eas build --platform android --profile preview
```
The first time, answer **Yes** to "Generate a new Android Keystore" (EAS stores it — keep using
EAS for that app so updates keep the same signature).
When each build finishes, its page on expo.dev shows an **Install** link and QR code. Testers open it
on the phone, download the APK and allow "Install unknown apps" for their browser once.

### Option 2 — Google Play internal testing (closest to the real store)
1. Play Console → **Create app** → name *ArtRestOS Staff*, app, free → create. (Repeat later for *ArtRestOS*.)
2. Build an app bundle:
   ```bash
   cd staffmobileapp
   eas build --platform android --profile production
   ```
3. Download the `.aab` from the build page. In Play Console: **Testing → Internal testing → Create new
   release** → upload the `.aab` → add release notes → **Save → Review release → Start rollout**.
   (Play requires the very first upload of each app to be done by hand like this.)
4. **Testers** tab → create an email list → add testers → copy the **opt-in link** and send it.
5. For later versions you can upload automatically: create a Google service-account key
   (https://docs.expo.dev/submit/android/), then
   `eas submit --platform android --profile production --latest`.

Play also asks you to complete the **App content** forms (privacy policy URL, data safety, ads, target
audience) before the first rollout — internal testing allows a draft state for most of them.

> The Missed Calls app stays on Option 1 (APK): it is built on an older Expo version, and it is a single
> companion phone at the host stand, not a store app.

---

## Part D — first run of the Staff app on each device
1. Open the app → **Set up this device**.
2. Mode: **Waiter / POS / Host** (phones and tablets for the floor) or **Kitchen display** (kitchen/bar tablet).
3. Server: **Cloud** → `https://<your-server>/res/api` → **Test connection**; or **Local hub** with the
   hub's LAN address.
4. Device name, then a **manager's** email and password (used once to authorize the device; never stored).
5. Staff tap their name and enter their **6-digit PIN** (PINs are set in Admin → Staff).

Role permissions decide what each person sees: reservations need `RESERVATION_MANAGE`, the kitchen
display needs `KDS_ACCESS`, guest QR requests need `ORDER_EDIT`, the shift report needs
`reports:shift:view`, HDM X/Z reports need `fiscal:receipt:print` / `REPORTS_VIEW` (Local hub only).

---

## Part E — web apps on the test server
The `deploy-web` GitHub workflow builds and deploys **api, website, admin, pos, kds, customer and
platform-admin** whenever `develop` is pushed (or run it by hand: GitHub → Actions → *deploy-web* →
**Run workflow**). So to publish the new logos/favicons on the test server:
```bash
git checkout develop
git merge feature/mobile-apps
git push origin develop
```
Then open the apps under `/res/admin`, `/res/pos`, `/res/kds`, `/res/m/...`, `/res` and
`/res/platform-admin` and hard-refresh (Ctrl+F5) to see the new favicon.

---

## Part F — publishing a new test version
1. Change code, commit.
2. For a user-visible version bump, edit `version` in `app.config.ts` (or `app.json` for Missed Calls).
   Build numbers increase automatically.
3. Run the same commands again:
   - iOS: `eas build --platform ios --profile production --auto-submit` → it appears in TestFlight;
     internal testers get it automatically, external groups need the new build added.
   - Android APK: `eas build --platform android --profile preview` → share the new link.
   - Play: `eas build --platform android --profile production` → `eas submit --platform android --latest`.

## Troubleshooting
- **"Bundle identifier is not available"** — the ID is taken by another Apple team; pick a new one in
  `app.config.ts` (`ios.bundleIdentifier`) and in App Store Connect.
- **Build fails on `npm ci`** — run `npm install` in that app folder, commit the updated
  `package-lock.json`, build again.
- **App opens but can't reach the server** — check the API address (Part A4) and that it is reachable
  from mobile data, not only office Wi-Fi.
- **Staff can't see a tab** — the role is missing the permission listed in Part D.
