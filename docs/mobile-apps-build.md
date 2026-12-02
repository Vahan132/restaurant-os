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
The staff and guest apps use `app.config.ts`, so `eas init` can't write the **project ID** itself —
it prints it (or shows it on expo.dev → the project → Overview). Paste it into that app's
`app.config.ts`, near the top, and commit:
```ts
const EAS_PROJECT_ID = 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx';
```
(Missed Calls uses `app.json`, so `eas init` writes it there; just commit the change.)
Run `eas init` again afterwards — it should now say the project is already linked.

### A4. Server address (already set)
- Both apps are built against the global API **`https://api.artrestos.am`** — it's preset in
  `build.base.env.EXPO_PUBLIC_API_BASE_URL` of `staffmobileapp/eas.json` and `customermobileapp/eas.json`.
  The domain must be live first (see `docs/artrestos-domain.md`).
- Staff app: a manager can still change the address on the device (e.g. a hub's LAN URL `http://<hub-ip>/api`).
- Guest app, optional: add `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` and
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` to the same `env` block (never as empty strings — EAS rejects `""`).
  Without them the Google button is hidden on that platform; phone and Apple sign-in still work.
- Guest app test builds (`preview`, `production`) allow **https only**; plain http is allowed only in
  `development` builds. The Staff app keeps http allowed because local hubs on the restaurant LAN are http.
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

After creating each record, open **App Information** and note the **Apple ID** (a number like
`6740000000`). Put it in that app's `eas.json` so uploads never have to ask:
```json
"submit": { "production": { "ios": { "ascAppId": "6740000000" }, "android": { ... } } }
```

Fill these too (TestFlight external testing and Play ask for them):

| | Value |
|---|---|
| Privacy policy URL | `https://artrestos.am/en/legal/privacy` |
| Support / marketing URL | `https://artrestos.am` |
| Contact email | `support@artrestos.am` |

> The privacy policy still has `[...]` placeholders (privacy email, data-retention window) and is written
> for restaurants, not for guests using the app. Fill the placeholders and add a short guest-app section
> (phone number, name, Apple/Google sign-in, camera used only to scan table QR codes, how to delete the
> account: Profile → Delete account) before **external** TestFlight or any public store release.
> Internal testing doesn't need it.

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
   Apple's reviewer must be able to get past the login. In **Test Information → Sign-in required** give:
   - Staff app: a demo restaurant's manager email + password (to enroll the device) and a staff
     member's 6-digit PIN. Make a separate demo restaurant for this, not a real one.
   - Guest app: a test phone number + code that always works, or note that browsing and the QR menu
     work without signing in.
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
3. Server: **Cloud** → `https://api.artrestos.am` (already filled in) → **Test connection**; or
   **Local hub** with the hub's LAN address (e.g. `http://192.168.1.20/api`).
4. Device name, then a **manager's** email and password (used once to authorize the device; never stored).
5. Staff tap their name and enter their **6-digit PIN** (PINs are set in Admin → Staff).

Role permissions decide what each person sees: reservations need `RESERVATION_MANAGE`, the kitchen
display needs `KDS_ACCESS`, guest QR requests need `ORDER_EDIT`, the shift report needs
`reports:shift:view`, HDM X/Z reports need `fiscal:receipt:print` / `REPORTS_VIEW` (Local hub only).

---

## Part E — web apps on the server
The `deploy-web` GitHub workflow builds and deploys **api, website, admin, pos, kds, customer and
platform-admin** on every push to `develop` (or by hand: GitHub → Actions → *deploy-web* →
**Run workflow**). Pushes that only change the mobile apps don't deploy anything.
Each restaurant's web apps are at `https://{slug}.artrestos.am/admin`, `/pos`, `/kitchen`,
`/qr-menu`; the website is `https://artrestos.am`, Platform Admin `https://platform.artrestos.am`
(see `docs/artrestos-domain.md`).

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

---

## Part G — start builds from GitHub (optional)
After the **first** build of each app and platform has been done from your PC (that's when EAS
creates the signing certificates and keystores, which needs your answers), later builds can start
from GitHub without your PC:

1. expo.dev → avatar → **Account settings → Access tokens → Create** → copy the token.
2. GitHub → repo → **Settings → Secrets and variables → Actions → New repository secret**:
   name `EXPO_TOKEN`, value the token.
3. For automatic uploads:
   - iOS: `ascAppId` in `eas.json` (Part A5), and an App Store Connect API key saved in EAS
     (`eas credentials` → iOS → production → *App Store Connect: Manage your API Key* → add). The first
     `--auto-submit` from your PC offers to create it.
   - Android: a Google service-account JSON key saved in EAS (`eas credentials` → Android → production →
     *Google Service Account* → upload; how to create one: https://docs.expo.dev/submit/android/), and the
     first `.aab` uploaded by hand (Part C, option 2).
4. GitHub → **Actions → mobile-build → Run workflow** → choose the app, platform, profile and whether
   to upload. The job only hands the build to Expo and finishes in ~2 minutes; follow the build on
   expo.dev. TestFlight / Play pick it up when it's done.

## Part H — before the first build: checklist
- [ ] `eas init` done in all three apps, project IDs pasted into `app.config.ts` (A3) and committed.
- [ ] `https://api.artrestos.am/health` (or `/docs`) opens on a phone over mobile data.
- [ ] App Store Connect records created; `ascAppId` in both `eas.json` files (A5).
- [ ] A demo restaurant with a manager login and a staff PIN exists, approved in Platform Admin
      (new signups can't sign in until they're approved).
- [ ] Guest app: decide on Google sign-in (fill the three client IDs, or leave it hidden for now) and
      check that phone sign-in codes are actually delivered on the server.
- [ ] Play Console: app created, **App content** forms done, first `.aab` uploaded by hand.

## Troubleshooting
- **"Duplicate native module dependencies: expo-font"** (from `npx expo-doctor`) — `expo-font` must stay
  pinned to the Expo SDK's version (`~14.0.12` for SDK 54) in `package.json`; `@expo/vector-icons` would
  otherwise pull a newer one and the native build fails.
- **"Bundle identifier is not available"** — the ID is taken by another Apple team; pick a new one in
  `app.config.ts` (`ios.bundleIdentifier`) and in App Store Connect.
- **Build fails on `npm ci`** — run `npm install` in that app folder, commit the updated
  `package-lock.json`, build again.
- **App opens but can't reach the server** — check the API address (Part A4) and that it is reachable
  from mobile data, not only office Wi-Fi.
- **Staff can't see a tab** — the role is missing the permission listed in Part D.
