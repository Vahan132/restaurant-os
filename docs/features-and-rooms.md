# Feature switches (FEATURES-1) and hourly rooms (ROOMS-1)

## Feature switches

Every switchable feature can be turned on/off **per restaurant account** from Platform Admin.

| Code | Feature | What turns off |
|---|---|---|
| `KDS` | Kitchen display | Web KDS, staff app kitchen mode, `/kds` API |
| `ROOMS` | Rooms by the hour | Room type on tables, room timers (`/rooms/*`) |
| `EDGE_HUB` | Local hub | Admin → Hubs (pairing/management) |
| `QR_MENU` | QR menu & guest orders | QR menu site, guest requests, POS/staff-app requests bell + tab |
| `RESERVATIONS` | Reservations | Admin + staff app reservations, online booking, Missed Calls ingest |
| `CONSUMER_APP` | Guest app listing | Restaurant hidden from the ArtRestOS guest app |
| `FISCAL_HDM` | Fiscal receipts (HDM) | Fiscal settings, HDM X/Z/reprint, auto-fiscalization on the hub |
| `ONLINE_PAYMENTS` | Online payments | Settings → Payments (gateway) |
| `EXPENSES` | Expenses | Write-offs → Expenses tab, `/expenses` API |
| `INVENTORY` | Inventory & recipes | Admin → Inventory section, all `/inventory/*` API |
| `SALES_IMPORT` | Sales import | Admin → Sales import |
| `AUDIT_LOG` | Audit log | Admin → Audit |
| `CUSTOM_ROLES` | Custom roles | Creating/editing/deleting roles (default roles stay) |

Core (always on): POS, orders, tables, menu, payments, staff, staff PINs.

**How it decides:** the account's subscription plan lists the codes it includes
(`Plan.features.enabledModules`). A super admin can force any code **On** or **Off**
for one account (`Organization.featureOverrides`); "Plan" follows the plan again.
Accounts without a plan get everything.

- Platform Admin → **Plans → Edit**: "Features in this plan" checkboxes. Saving applies to every account on the plan right away.
- Platform Admin → **Organizations → <account> → Features**: Plan / On / Off per feature.
- The API answers a switched-off feature with `403 FEATURE_DISABLED`; the public QR menu / booking pages answer "not available".
- Apps read `GET /features` (enabled codes) and hide what's off. Changes reach the apps within ~1 minute (cached 30–60 s).
- Local hubs: the effective list is stored on the organization (`Organization.enabledFeatures`) and arrives with the normal config sync.
- Migration `20261202000100_features_and_rooms` adds `ROOMS` and `CONSUMER_APP` to every existing plan, so nothing changes for current accounts until you untick them.

## Rooms by the hour

For game hubs, karaoke, VIP rooms: a room is a table of kind **Room** with a price per hour.

1. Admin → Tables → Add/Edit table → **Room (by the hour)**: price per hour, free minutes
   (minutes over a full hour that aren't charged), and — when fiscal receipts are on — the
   ATG code and department used on the receipt line.
2. POS / staff app: tapping a free room **starts its timer** and opens the room's bill.
   The tile shows the running time and the amount so far; food and drinks go on the same bill.
3. On the order (and checkout) screen: **Stop & add to bill** adds one line
   "<room> · time" — quantity = hours, price = hourly rate. **Cancel timer** (needs
   `ORDER_CANCEL`) stops without charging. **Start timer** starts a new run on the same bill.
4. The bill can't be closed while the timer runs (`ROOM_TIMER_RUNNING`).

Charging: per **started** hour, at least 1 hour. With 10 free minutes: 1 h 10 min → 1 hour,
1 h 11 min → 2 hours. The rate is fixed when the timer starts.

API: `GET /rooms/timers`, `POST /rooms/:tableId/timer/start|stop|discard` (branch-scoped).

## Deploy notes
- Deploy the API (migration runs on start) **and update the local hubs with the same release** —
  older hub images can't store the new organization/table fields from the cloud sync.
- Mobile staff app: needs a new build (`eas build`) for the room timer and hidden tabs.

## Type of business (BIZTYPE-1)

`Organization.businessType`: **RESTAURANT** (default), **BAR**, **ENTERTAINMENT**, **MIXED**.
It sets defaults and wording — not limits.

- **Defaults:** restaurants and bars start without Rooms; entertainment and mixed keep it.
  Effective feature = super-admin override → else (in the plan AND not off for the type).
  Entertainment venues create new spots as **Room** by default.
- **Wording:** admin "Tables" → "Rooms & stations" (entertainment) / "Tables & rooms" (mixed);
  seats → players; POS/staff-app home title and tab follow.
- **Home emphasis:** entertainment/mixed POS + staff app show a **Running now** row first;
  entertainment lists free spaces before the rest.
- **Where it's set:** website signup ("What kind of place is it?", also `/signup?type=ENTERTAINMENT`),
  Admin → Settings → Profile → Type of business (`PUT /features/business-type`, SETTINGS_MANAGE,
  cloud only), Platform Admin → Organizations → Features (type selector).
- `GET /features` now returns `{ enabled, businessType }`.
- Website home has a "For every kind of place" section linking into signup with the type.
- Migration `20261202000200_business_type`: existing accounts that already have rooms become MIXED
  (so they keep Rooms); everyone else is RESTAURANT.
