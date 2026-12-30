# Windows hub without Docker (HUB-NATIVE)

The edge hub for Windows PCs that cannot run Docker Desktop (Windows 10 before
22H2, no virtualization, low memory). Same hub as `docker-compose.edge.yml` —
API in EDGE mode, POS / Kitchen / Admin, local PostgreSQL, LAN proxy, self-update
— run as plain Windows processes. The Docker hub is unchanged and stays the way
to run a hub on Linux.

Operator guide: [`../windows/EDGE_HUB_WINDOWS_NATIVE_GUIDE.md`](../windows/EDGE_HUB_WINDOWS_NATIVE_GUIDE.md).

## How it maps to the Docker hub

| Docker hub                         | Native hub                                                    |
| ---------------------------------- | ------------------------------------------------------------- |
| `postgres` container               | Windows service `RestaurantOSPostgres` (bundled PostgreSQL 16) |
| `api` container + entrypoint       | `hub/supervisor.cjs` builds the env, migrates, runs `dist/main.js` |
| `admin` / `pos` / `kds` containers | Next.js standalone servers, bound to 127.0.0.1                |
| `proxy` (nginx) container          | `hub/proxy.cjs` — same routes as `api/edge-proxy/nginx.conf`  |
| `updater` container                | the supervisor's updater + `hub-run.ps1` rollback             |
| `restart: unless-stopped`          | scheduled task `RestaurantOS Hub` (at boot + 5-minute watchdog, LOCAL SERVICE) |
| `edge_data` volume (`/data`)       | `C:\RestaurantOS\data\edge`                                   |

The API's environment is **generated from the compose file**: the build copies the
`api.environment` block of `docker-compose.edge.yml` into `api-env.json`, and the
supervisor resolves it against `.env.edge` the way compose would. Add a variable to
the compose file and the native hub gets it too. Only three values differ natively:
`DATABASE_URL`, `EDGE_IDENTITY_PATH` and `MEDIA_DEV_DIR`.

The dashboard offers both setups (Hubs → Download hub package): `setup: 'native'`
on `POST /edge-nodes/provision` returns the pre-paired `.env.edge` plus one
`install.cmd` that fetches and runs `install-hub-native.ps1`
(`hub-bundle.builder.ts`).

If you change the routes in `api/edge-proxy/nginx.conf`, change `hub/proxy.cjs`
(and its test) to match.

## On the hub

```
C:\RestaurantOS\
  runtime\<id>\node\node.exe, pgsql\…        private Node + PostgreSQL
  releases\<bundle>\api, admin, pos, kds, hub   one folder per version
  current-release.txt, current-runtime.txt   what the launcher starts
  previous-*.txt, pending-update.json        rollback bookkeeping
  .env.edge                                  settings + secrets
  data\pg  data\edge  logs\
  hub-run.ps1  hub.ps1  hub.cmd              launcher + control (copied from the release)
```

Update flow: the supervisor reads `hub-windows.json`, downloads and checks
(sha256) the new zips, unpacks them next to the running version, switches
`current-*.txt`, writes `pending-update.json` and exits. `hub-run.ps1` starts the
new version; when it answers on `/health` the supervisor deletes the pending mark.
If it does not get healthy in two starts, the launcher switches back.

Auto-update follows `EDGE_AUTO_UPDATE` / `EDGE_AUTO_UPDATE_MINUTES` from
`.env.edge`, and the dashboard's "Update now" works through the same
`update-request` file as the Docker updater.

## Files here

| File                 | What it is                                                         |
| -------------------- | ------------------------------------------------------------------ |
| `hub/supervisor.cjs` | runs everything, restarts what exits, logs, updates                |
| `hub/proxy.cjs`      | LAN reverse proxy (no dependencies)                                |
| `hub/api-env.cjs`    | compose `api.environment` → API env                                |
| `hub/unzip.cjs`      | zip extractor (zip64, long paths) used by installer + updater      |
| `hub/root/*`         | launcher and control scripts placed at the hub root                |
| `build-bundle.ps1`   | builds the bundle (Windows)                                        |
| `smoke-test.ps1`     | installs a built bundle and checks it end to end (Windows, admin)  |
| `test/hub.test.cjs`  | tests for the Node scripts — run on any OS                         |

The installer itself is `../windows/install-hub-native.ps1`, so that
`mirror-hub.yml` publishes it with the other installers.

## Build, test, release

```bash
node --test api/windows-native/test/      # any OS, about 90 s
```

```powershell
# Windows, Node 20 + pnpm on PATH. Builds in a work folder; your tree is untouched.
.\api\windows-native\build-bundle.ps1                       # -> out\hub-windows\
.\api\windows-native\smoke-test.ps1 -BundleDir out\hub-windows   # elevated; not on a PC with a real hub
```

CI (`.github/workflows/hub-windows-bundle.yml`) does all three on every push to
`develop` that touches `api/`, `admin/`, `pos/` or `kds/`, and publishes a bundle
that passed to the `win-bundle` release of the public hub repo. A manual run
builds and tests only, unless you tick **publish**.

The Next apps are built with `NEXT_OUTPUT=standalone` (see each `next.config.mjs`);
every other build of those apps is unaffected.

## Not covered

- Moving an existing Docker hub's data to a native hub.
- `EDGE_SEED=true` (the temporary smoke seed needs ts-node, which is not shipped).
- PostgreSQL itself is not auto-updated; re-running the installer with a newer
  bundle is how its binaries change.
