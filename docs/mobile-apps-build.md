# Mobile apps — TestFlight and Android internal testing

Three mobile apps ship from this repo:

| App | Folder | iOS bundle ID / Android package | Platforms |
|---|---|---|---|
| **ArtRestOS Staff** (waiter, POS, host/reservations, kitchen display) | `staffmobileapp/` | `am.artrestos.staff` | iOS + Android |
| **ArtRestOS** (guest app: discovery, booking, QR ordering) | `customermobileapp/` | `am.artrestos.app` | iOS + Android |
| **ArtRestOS Missed Calls** (missed-call sync for the host phone) | `mobile-reservation/android-missed-call-sync/` | `am.artrestos.missedcalls` | Android only |

All builds run on Expo's cloud build service (EAS), so a Mac isn't needed.

## 0. One-time setup (≈10 min)

1. Install the EAS command line tool and sign in with the Expo account that will own the apps:
   ```bash
   npm i -g eas-cli
   eas login
   ```
2. **Apple:** an Apple Developer Program membership, signed in to App Store Connect. EAS creates the
   certificates, provisioning profiles and bundle IDs for you during the first iOS build; just sign in
   with your Apple ID when it asks.
3. **App Store Connect:** create one app record per iOS app (My Apps → +):
   - *ArtRestOS Staff*, bundle ID `am.artrestos.staff`, SKU `artrestos-staff`
   - *ArtRestOS*, bundle ID `am.artrestos.app`, SKU `artrestos-app`

   (If the bundle IDs don't show in the list yet, run the first `eas build` below — it registers them —
   then create the records.)
4. **Google Play (only if you use the Play internal testing track):** create the apps
   *ArtRestOS Staff* (`am.artrestos.staff`) and *ArtRestOS* (`am.artrestos.app`) in Play Console.
   Play requires the **first** upload of each app to be done by hand in the console (step 3B).

## 1. Set the server address

- **Staff app:** nothing to bake in. Each device asks for the server address (cloud API or local hub)
  when a manager sets it up. Optionally pre-fill it by setting `EXPO_PUBLIC_API_BASE_URL` in
  `staffmobileapp/eas.json` (`build.base.env`), e.g. `https://your-domain/res/api`.
- **Guest app:** the API address **must** be set before building — open `customermobileapp/eas.json`
  and set `build.base.env.EXPO_PUBLIC_API_BASE_URL` (e.g. `https://your-domain/res/api`). Google
  sign-in client IDs go in the same block (blank = Google button disabled; phone OTP and Apple still work).

> The API should be reachable from phones over the internet (not only via Tailscale). Plain `http`
> works in these test builds (App Transport Security / cleartext are relaxed), but switch to `https`
> before the public App Store release.

## 2. Link each app to EAS (first time only)

```bash
cd staffmobileapp && npm install && eas init        # creates the EAS project
cd ../customermobileapp && npm install && eas init
cd ../mobile-reservation/android-missed-call-sync && npm install && eas init
```

For the two apps that use `app.config.ts` (staff and guest), `eas init` prints a project ID. Store it
so every build picks it up:

```bash
eas env:create --name EAS_PROJECT_ID --value <printed-id> --environment production --environment preview --visibility plaintext
```

(or add `"EAS_PROJECT_ID": "<id>"` to `build.base.env` in that app's `eas.json`).

## 3. Build and upload

### A. iOS → TestFlight

```bash
cd staffmobileapp
eas build --platform ios --profile production --auto-submit
cd ../customermobileapp
eas build --platform ios --profile production --auto-submit
```

`--auto-submit` uploads to App Store Connect when the build finishes (~15–25 min). Then in App Store
Connect → TestFlight: answer the export-compliance question (already declared “no non-exempt
encryption”), add your internal testers group, and they get it in the TestFlight app.

### B. Android → internal testing

**Option 1 — fastest (no Play Console):** installable APKs shared by link/QR:

```bash
cd staffmobileapp && eas build --platform android --profile preview
cd ../customermobileapp && eas build --platform android --profile preview
cd ../mobile-reservation/android-missed-call-sync && eas build --platform android --profile preview
```

Each build page has a link/QR code testers open on their Android phone to install.

**Option 2 — Play internal testing track:**

```bash
cd staffmobileapp && eas build --platform android --profile production
```

Upload the first `.aab` by hand in Play Console → Testing → Internal testing → Create release.
After that, later builds can go up automatically with `eas submit --platform android --latest`
(needs a Play service-account key — see https://docs.expo.dev/submit/android/).

> The Missed Calls app is still on Expo SDK 51 (its call-log and foreground-service libraries), so
> distribute it with Option 1 (APK). It's a single-device companion for the host phone.

## 4. First run of the Staff app (each device)

1. Open the app → **Set up this device**.
2. Pick the mode: **Waiter / POS / Host** or **Kitchen display**.
3. Server: *Cloud* with the API address (e.g. `https://your-domain/res/api`) — tap **Test connection** —
   or *Local hub* with the hub's LAN address.
4. Device name, then a **manager's** email + password (used once to authorize the device; not stored).
5. Staff then tap their name and enter their 6-digit PIN (set PINs in admin → Staff).

What each role sees comes from the role's permissions in admin:
- Tables / orders / checkout: `ORDER_*`, `PAYMENT_PROCESS`, `DISCOUNT_APPLY`, …
- Reservations tab + missed calls: `RESERVATION_MANAGE` (and *Reservations* enabled in settings)
- Requests tab (guest QR orders): `ORDER_EDIT`
- Kitchen display: `KDS_ACCESS`
- Shift report: `reports:shift:view`; fiscal X/Z: `fiscal:receipt:print` / `REPORTS_VIEW` (hub only)

## 5. New versions

- Bump `version` in `app.config.ts` / `app.json` for a user-visible release; build numbers
  auto-increment (`autoIncrement` + `appVersionSource: remote`).
- Re-run the same `eas build … --auto-submit` command.

## Checks done before handing over

- `staffmobileapp`: `npm run typecheck`, `npm test`, `expo export` for iOS and Android (Hermes bundles),
  `expo prebuild` (native config: bundle IDs, ATS, cleartext, splash/icon) all pass.
- `customermobileapp`: typecheck + unit tests with the regenerated API client.
- Not done here: a native compile on EAS and testing on a physical device against a live server — the
  first EAS build is the native compile.
