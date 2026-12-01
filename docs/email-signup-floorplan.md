# Email (Resend), signup verification, password reset, room plans — and the data reset

Changes in this batch:

| Area | What |
|---|---|
| Platform Admin → **Email** | Resend API key (stored encrypted with `FISCAL_MASTER_KEK`), sender name, `no-reply@` / `support@` addresses, on/off switch, "Send test email". |
| Platform Admin → **Change password** | Top bar link → `/account`. Needs the current password; signs out other sessions. |
| Platform admin seed | `prisma/seed-platform-admin.ts` — creates `support@artrestos.am` as SUPER_ADMIN. |
| Signup | No auto-login any more. The owner gets a confirmation email from `no-reply@artrestos.am`; login is blocked (`EMAIL_NOT_VERIFIED`) until the link `artrestos.am/<locale>/verify-email?token=…` is opened (valid 48 h, "send again" with a 60 s cooldown). |
| Forgot password | Email from `no-reply@` with `artrestos.am/<locale>/reset-password?token=…` (1 h, single use). Resetting also confirms the email. Restaurant admin login (`{slug}.artrestos.am/admin/login`) now has "Forgot password?". |
| Tables → Floor Plan | **Draw room plan** per floor: room outline (rectangle / L / U / T / octagon, or drag/add/remove corners), real size in metres, walls, doors, windows, entrance, bar, counter, cashier, kitchen, restroom, stairs, stage, pillars, plants, sofas, zones, text labels; tables placed with shape (round / square / rectangle / oval / booth), size and rotation, chairs drawn from the seat count. The live Floor Plan tab shows the plan with table status colours. |
| Data reset | `prisma/reset-keep-catalog.ts` — wipes all data except catalog, attribute taxonomy, plans, email settings. |

New API endpoints: `GET/PUT /platform/email-settings`, `POST /platform/email-settings/test`,
`POST /platform/auth/change-password`, `POST /auth/verify-email`, `POST /auth/resend-verification`,
`PUT /floors/:id/layout`. Migration: `20261129000100_email_and_floor_layout`.

---

## 1. Resend: verify the domain (once)

1. resend.com → **Domains → Add domain** → `artrestos.am` (region: EU is closest).
2. Resend shows DNS records (an MX + TXT for the `send` subdomain, a DKIM TXT `resend._domainkey`, optionally DMARC).
   Add them in **Cloudflare → DNS** exactly as shown, with **Proxy status: DNS only** (grey cloud) — mail records must not be proxied.
3. Wait until Resend shows the domain as **Verified**.
4. **API Keys → Create** → permission *Sending access*, domain `artrestos.am`. Copy the `re_…` key.

`support@artrestos.am` and `no-reply@artrestos.am` don't need mailboxes in Resend to *send*. To *receive* replies at
`support@`, the domain needs a mailbox provider (e.g. Cloudflare Email Routing → forward to your Gmail).

## 2. Server `.env` checks

```
FISCAL_MASTER_KEK=<64 hex chars>   # required to store the Resend key encrypted; `openssl rand -hex 32` if empty — never change it once set
PLATFORM_ROOT_DOMAIN=artrestos.am   # links in emails go to https://artrestos.am/...
# optional:
# PUBLIC_WEBSITE_URL=https://artrestos.am
# RESEND_API_KEY=re_...             # fallback if you don't want to store the key in Platform Admin
```

## 3. Deploy

Push to `develop` (or run **deploy-web**). The API container runs `prisma migrate deploy` on start, which adds the
`floors.layout` column and the `platform_email_settings` / `email_verification_tokens` tables.

## 4. Wipe the test data (keeps the catalog)

**Back up first**, on the droplet:

```bash
cd ~/restaurant-os
docker compose exec -T postgres pg_dump -U restaurantos -Fc restaurantos > ~/backup-$(date +%F-%H%M).dump
```

Dry run — lists what will be kept and wiped, changes nothing:

```bash
docker compose exec api node node_modules/ts-node/dist/bin.js --transpile-only prisma/reset-keep-catalog.ts
```

Wipe (one transaction; rolls back if any kept table would lose rows):

```bash
docker compose exec -e CONFIRM_RESET=wipe-all-data api \
  node node_modules/ts-node/dist/bin.js --transpile-only prisma/reset-keep-catalog.ts --yes
docker compose restart api
```

Kept: `catalog_categories`, `catalog_items`, `consumer_attribute_categories`, `consumer_attribute_values`, `plans`,
`platform_email_settings`, `_prisma_migrations`. Everything else — organizations, restaurants, users, menus, tables,
orders, inventory, reservations, platform users, hubs, audit log — is removed. Paired hubs will no longer match the
cloud; re-install/re-pair them.

Restore if needed: `docker compose exec -T postgres pg_restore -U restaurantos -d restaurantos --clean < ~/backup-….dump`

## 5. Create the platform admin `support@artrestos.am`

```bash
docker compose exec api node node_modules/ts-node/dist/bin.js --transpile-only prisma/seed-platform-admin.ts
```

It prints a generated password once. (Or pass your own: `-e SEED_ADMIN_PASSWORD='…'`. Existing admin: add
`--reset-password`.) Sign in at `https://platform.artrestos.am`, then **Change password** (top right).

## 6. Turn on email

Platform Admin → **Email** → paste the Resend key → **Save** → **Turn on** → **Send test** to your own address.

## 7. Test the flows

1. `https://artrestos.am/signup` → finish the wizard → "Check your inbox".
2. Try to sign in before confirming → "Confirm your email first" + "Send the link again".
3. Open the email link → "Email confirmed" → sign in → admin at `https://<slug>.artrestos.am/admin`.
4. `https://artrestos.am/forgot-password` → email → set a new password → sign in.
5. Admin → **Tables** → **Draw room plan** → draw, place tables → **Save** → the Floor Plan tab shows the room with live table colours.

Without a key (local dev, hubs), emails are not sent; the API logs them with the link (`[EMAIL NOT SENT …] links=…`).

---

## Account activation after email confirmation (SIGNUP-ACTIVATE-1)

| Step | Organization / subscription |
|---|---|
| Owner submits signup with a plan | Account created; subscription **PENDING**, chosen plan attached, no trial dates. Login blocked (`EMAIL_NOT_VERIFIED`). |
| Owner opens the confirmation link (or resets the password via email) | Subscription **PENDING → TRIALING**, 14-day trial starts *now*; history row `email_verified` (SYSTEM). Owner can sign in. |
| Platform admin, before confirmation | Organization shows a yellow **PENDING** badge. Setting the status to TRIALING turns the account on by hand (trial starts then). |

Mechanics: `VerifyEmailUseCase` / `ResetPasswordUseCase` publish `identity.user.email_verified`; the platform
`EmailVerifiedListener` runs `ActivatePendingSubscriptionUseCase` (idempotent — only PENDING changes). Accounts created
in Platform Admin are unchanged (TRIALING immediately). Migration `20261201000100_subscription_pending` adds the enum value.
There is still no payment step: when the trial ends, converting to a paid plan is a later task (Paynet).
