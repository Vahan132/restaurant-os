# artrestos.am — domain, HTTPS and URL layout

## URL layout

| URL | What |
|---|---|
| `https://artrestos.am` | Marketing website (signup, pricing, account). `www.` redirects here. |
| `https://{slug}.artrestos.am/admin` | Restaurant admin |
| `https://{slug}.artrestos.am/pos` | POS (waiter / cashier) |
| `https://{slug}.artrestos.am/kitchen` | Kitchen display (KDS) |
| `https://{slug}.artrestos.am/qr-menu?qr=T5` | Guest QR menu (`/` on the subdomain redirects here) |
| `https://api.artrestos.am` | The one global API (mobile apps, hubs, Swagger at `/docs`) |
| `https://platform.artrestos.am` | Platform super-admin |
| `http://<droplet-ip>/res/api` | Legacy alias, so already-paired hubs keep syncing |

`{slug}` is the restaurant's slug (reserved names such as `api`, `admin`, `www`, `platform` can't be taken).
Every host also serves same-origin `/api` and `/socket.io`, which nginx forwards to the same API, so the web
apps never make cross-origin calls and the API reads the restaurant from the `Host` header
(`PLATFORM_ROOT_DOMAIN=artrestos.am`).

Hubs serve the same paths on the LAN: `http://<hub-ip>/pos`, `/kitchen`, `/admin`, `/api`, `/setup`.
Old `/res/pos|kds|admin` bookmarks redirect.

Config: `proxy/nginx.conf` (+ `api-locations.inc`, `cloudflare-realip.inc`), hub: `api/edge-proxy/nginx.conf`.

## One-time setup

### 1. Move DNS to Cloudflare (free)
1. https://dash.cloudflare.com → **Add a domain** → `artrestos.am` → **Free** plan.
2. Cloudflare shows two nameservers (`xxx.ns.cloudflare.com`). At the `.am` registrar, replace the domain's
   nameservers with those two. Activation usually takes minutes, sometimes a few hours.

### 2. DNS records (all **Proxied** — orange cloud)
| Type | Name | Content |
|---|---|---|
| A | `@` | droplet IPv4 |
| A | `*` | droplet IPv4 |

`api`, `platform` and `www` are covered by `*`. Delete any records Cloudflare imported that point elsewhere.

### 3. Certificate for the server (Cloudflare Origin Certificate — valid 15 years, no renewals)
1. Cloudflare → **SSL/TLS → Origin Server → Create Certificate** → RSA, hostnames `artrestos.am` and
   `*.artrestos.am`, validity 15 years → **Create**.
2. On the droplet:
   ```bash
   cd ~/restaurant-os && mkdir -p certs
   nano certs/origin.pem   # paste "Origin Certificate"
   nano certs/origin.key   # paste "Private key" (shown only once)
   chmod 600 certs/origin.key
   ```
   (`certs/` is gitignored. Until these exist, `scripts/ensure-cert.sh` — run by every deploy — makes a
   self-signed placeholder so nginx still starts.)

### 4. Cloudflare SSL settings
- **SSL/TLS → Overview → Full (strict)** (use **Full** only while the placeholder is in place).
- **SSL/TLS → Edge Certificates → Always Use HTTPS: On**.
- **Network → WebSockets: On** (default) — POS/KDS realtime needs it.

### 5. Server `.env` (`~/restaurant-os/.env`)
```
PLATFORM_ROOT_DOMAIN=artrestos.am
CORS_ORIGINS=https://artrestos.am
PUBLIC_API_URL=https://api.artrestos.am
HTTPS_PORT=443
COMPOSE_PROFILES=bundled-proxy
```
Open the port: `sudo ufw allow 443/tcp` (and in the DigitalOcean cloud firewall, if one is attached).

### 6. Deploy
Push to `develop` (the workflow rebuilds all images because it changed) or run **deploy-web** manually.
Then check:
- `https://api.artrestos.am/docs`
- `https://artrestos.am`
- `https://demo.artrestos.am/pos` (any existing restaurant slug)
- `https://platform.artrestos.am/login`

### 7. After the switch
- **Reprint table QR codes** from Admin → Tables: new codes are `https://{slug}.artrestos.am/qr-menu?qr=…`.
- Hubs keep working through the legacy IP alias. When convenient, re-point them to `https://api.artrestos.am`
  on the hub's `/setup` page.
- Old `http://<droplet-ip>/res/admin|pos|kds|m` links stop working (the IP now serves only the API alias).
- Optional hardening: allow ports 80/443 only from Cloudflare's IP ranges (https://www.cloudflare.com/ips/)
  in the droplet firewall, so nobody can bypass Cloudflare.

## Mobile apps are not deployed to the server
`deploy-web` ignores pushes that only touch `staffmobileapp/`, `customermobileapp/`, `mobile-reservation/`,
`ArtRestOS-logo-kit/`. The droplet still receives those folders through `git pull`. To drop them from the
server's checkout later (one time, on the droplet):
```bash
cd ~/restaurant-os
git sparse-checkout set --no-cone '/*' '!/staffmobileapp/' '!/customermobileapp/' '!/mobile-reservation/' '!/ArtRestOS-logo-kit/'
```
Undo with `git sparse-checkout disable`.
