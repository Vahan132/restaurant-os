'use strict';
/**
 * HUB-NATIVE - the Windows hub supervisor (no Docker).
 *
 * One long-running process, started at boot by the "RestaurantOS Hub" scheduled
 * task through hub-run.ps1. It does what docker-compose.edge.yml does:
 *
 *   * builds the API environment from .env.edge + the persisted pairing identity
 *     (the container entrypoint's job) and applies database migrations,
 *   * runs the API, the three Next apps (admin / pos / kds) and the LAN proxy,
 *     restarting any that exits (the API exits on purpose after pairing),
 *   * keeps size-limited logs in <root>\logs,
 *   * updates the hub in place (the updater container's job): on a timer, or when
 *     the API drops `update-request` after "Update now" in the dashboard.
 *
 * PostgreSQL is NOT started here: it is its own Windows service, so it gets a
 * clean shutdown when Windows stops.
 *
 * Folder layout (root = C:\RestaurantOS by default):
 *   runtime\<id>\node\node.exe, runtime\<id>\pgsql\...
 *   releases\<bundle>\{api,admin,pos,kds,hub}, release.json, api-env.json
 *   current-release.txt, current-runtime.txt   <- what hub-run.ps1 starts
 *   data\edge\  (identity, media, update handshake)   data\pg\  logs\  .env.edge
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const net = require('net');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { extractZip } = require('./unzip.cjs');
const { resolveApiEnv, parseEnvFile } = require('./api-env.cjs');

const RELEASE_DIR = path.resolve(__dirname, '..');
const ROOT = path.resolve(process.env.HUB_ROOT || path.join(RELEASE_DIR, '..', '..'));
const DATA_DIR = path.join(ROOT, 'data', 'edge');
const LOG_DIR = path.join(ROOT, 'logs');
const ENV_FILE = path.join(ROOT, '.env.edge');
const IDENTITY_FILE = path.join(DATA_DIR, 'edge-identity.env');
const PENDING_FILE = path.join(ROOT, 'pending-update.json');
const UPDATE_REQUEST_FILE = path.join(DATA_DIR, 'update-request');
const UPDATE_STATUS_FILE = path.join(DATA_DIR, 'update-status.json');

const DEFAULT_MANIFEST_URL =
  'https://github.com/Vahan132/restaurant-os-hub/releases/download/win-bundle/hub-windows.json';
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;
/** A freshly installed update must become healthy within this, or it is rolled back. */
const PENDING_HEALTH_TIMEOUT_MS = 6 * 60 * 1000;

// ---- small helpers -----------------------------------------------------------

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    if (fallback !== undefined) return fallback;
    throw err;
  }
}
function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').trim();
  } catch {
    return '';
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Append-only log file capped at `maxBytes`, keeping `keep` older files. */
class RotatingLog {
  constructor(file, maxBytes = 10 * 1024 * 1024, keep = 5) {
    this.file = file;
    this.maxBytes = maxBytes;
    this.keep = keep;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.open();
  }
  open() {
    this.fd = fs.openSync(this.file, 'a');
    this.size = fs.fstatSync(this.fd).size;
  }
  write(chunk) {
    try {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      if (this.size + buf.length > this.maxBytes) this.rotate();
      fs.writeSync(this.fd, buf);
      this.size += buf.length;
    } catch {
      /* logging must never take the hub down */
    }
  }
  rotate() {
    fs.closeSync(this.fd);
    for (let i = this.keep - 1; i >= 1; i--) {
      try { fs.renameSync(`${this.file}.${i}`, `${this.file}.${i + 1}`); } catch { /* absent */ }
    }
    try { fs.renameSync(this.file, `${this.file}.1`); } catch { /* absent */ }
    this.open();
  }
}

const hubLog = new RotatingLog(path.join(LOG_DIR, 'hub.log'));
function log(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  hubLog.write(line);
  process.stdout.write(line);
}

// ---- configuration -----------------------------------------------------------

const release = readJson(path.join(RELEASE_DIR, 'release.json'));
const apiEnvPairs = readJson(path.join(RELEASE_DIR, 'api-env.json'));

/** .env.edge, re-read on every use so an edit only needs a restart of the API. */
function settings() {
  let text = '';
  try { text = fs.readFileSync(ENV_FILE, 'utf8'); } catch { /* missing = defaults */ }
  return parseEnvFile(text);
}

function ports(vars = settings()) {
  return {
    api: Number(vars.PORT || 3001),
    http: Number(vars.HTTP_PORT || 80),
    pg: Number(vars.EDGE_PG_PORT || 54320),
    admin: 4001,
    pos: 4002,
    kds: 4003,
  };
}

function databaseUrl(vars) {
  const user = encodeURIComponent(vars.EDGE_DB_USER || 'restaurantos');
  const pass = encodeURIComponent(vars.EDGE_DB_PASSWORD || 'restaurantos');
  const name = encodeURIComponent(vars.EDGE_DB_NAME || 'restaurantos');
  return `postgresql://${user}:${pass}@127.0.0.1:${ports(vars).pg}/${name}?schema=public`;
}

/**
 * The API's environment: compose's `api.environment` resolved against .env.edge,
 * then the persisted pairing identity on top (the entrypoint sources it last, so
 * it wins), then the values that differ natively - Windows paths and the local
 * Postgres address.
 */
function apiEnvironment() {
  const vars = settings();
  let identity = {};
  try {
    identity = parseEnvFile(fs.readFileSync(IDENTITY_FILE, 'utf8'));
  } catch {
    /* not paired yet -> setup mode */
  }
  return {
    ...process.env,
    ...resolveApiEnv(apiEnvPairs, vars),
    ...identity,
    DATABASE_URL: databaseUrl(vars),
    EDGE_IDENTITY_PATH: IDENTITY_FILE,
    MEDIA_DEV_DIR: path.join(DATA_DIR, 'media'),
    APP_BUILD: release.apiBuild || '',
  };
}

// ---- child processes ---------------------------------------------------------

class Child {
  /** @param spec { name, cwd, args, env: () => object } */
  constructor(spec) {
    this.spec = spec;
    this.log = new RotatingLog(path.join(LOG_DIR, `${spec.name}.log`));
    this.proc = null;
    this.stopping = false;
    this.backoffMs = 1000;
    this.timer = null;
  }
  start() {
    if (this.stopping) return;
    const { name, cwd, args, env } = this.spec;
    const startedAt = Date.now();
    this.log.write(`\n[${new Date().toISOString()}] --- starting ${name} ---\n`);
    let proc;
    try {
      proc = spawn(process.execPath, args, {
        cwd,
        env: env(),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      log(`${name}: could not start (${err.message})`);
      this.scheduleRestart(startedAt, false);
      return;
    }
    this.proc = proc;
    proc.stdout.on('data', (d) => this.log.write(d));
    proc.stderr.on('data', (d) => this.log.write(d));
    proc.on('error', (err) => log(`${name}: ${err.message}`));
    proc.on('exit', (code, signal) => {
      this.proc = null;
      if (this.stopping) return;
      log(`${name} exited (code ${code === null ? signal : code}) - restarting`);
      // A clean exit is deliberate (the API restarts itself after pairing).
      this.scheduleRestart(startedAt, code === 0);
    });
    log(`${name} started (pid ${proc.pid})`);
  }
  scheduleRestart(startedAt, clean) {
    if (this.stopping) return;
    if (clean || Date.now() - startedAt > 60000) this.backoffMs = 1000;
    const delay = clean ? 500 : this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, 30000);
    this.timer = setTimeout(() => this.start(), delay);
  }
  stop() {
    this.stopping = true;
    clearTimeout(this.timer);
    const proc = this.proc;
    if (!proc) return Promise.resolve();
    return new Promise((resolve) => {
      const force = setTimeout(() => { try { proc.kill('SIGKILL'); } catch { /* gone */ } }, 5000);
      proc.once('exit', () => { clearTimeout(force); resolve(); });
      try { proc.kill(); } catch { resolve(); }
    });
  }
}

function nextApp(name, port) {
  return new Child({
    name,
    cwd: path.join(RELEASE_DIR, name),
    args: ['server.js'],
    // 127.0.0.1 only: devices reach the apps through the proxy, never directly.
    env: () => ({ ...process.env, NODE_ENV: 'production', PORT: String(port), HOSTNAME: '127.0.0.1' }),
  });
}

function buildChildren() {
  const p = ports();
  return [
    new Child({
      name: 'api',
      cwd: path.join(RELEASE_DIR, 'api'),
      args: ['dist/main.js'],
      env: apiEnvironment, // rebuilt on every start: picks up a new pairing identity
    }),
    nextApp('admin', p.admin),
    nextApp('pos', p.pos),
    nextApp('kds', p.kds),
    new Child({
      name: 'proxy',
      cwd: __dirname,
      args: [path.join(__dirname, 'proxy.cjs')],
      env: () => ({
        ...process.env,
        HTTP_PORT: String(ports().http),
        HUB_API_PORT: String(ports().api),
        HUB_ADMIN_PORT: String(p.admin),
        HUB_POS_PORT: String(p.pos),
        HUB_KDS_PORT: String(p.kds),
      }),
    }),
  ];
}

// ---- database ----------------------------------------------------------------

function portOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.connect(port, host);
    const done = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(2000, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function prismaCli() {
  const candidates = [
    path.join(RELEASE_DIR, 'api', 'prisma-cli', 'node_modules', 'prisma', 'build', 'index.js'),
    path.join(RELEASE_DIR, 'api', 'node_modules', 'prisma', 'build', 'index.js'),
  ];
  return candidates.find((c) => fs.existsSync(c));
}

/** `prisma migrate deploy`, retried until it works (Postgres may still be starting). */
async function migrate() {
  const cli = prismaCli();
  if (!cli) throw new Error('The Prisma CLI is missing from this release');
  const migrateLog = new RotatingLog(path.join(LOG_DIR, 'migrate.log'));
  for (let attempt = 1; ; attempt++) {
    const pgPort = ports().pg;
    if (!(await portOpen(pgPort))) {
      if (attempt % 6 === 1) log(`waiting for PostgreSQL on 127.0.0.1:${pgPort} ...`);
      await sleep(5000);
      continue;
    }
    log('applying database migrations (prisma migrate deploy) ...');
    const result = spawnSync(process.execPath, [cli, 'migrate', 'deploy'], {
      cwd: path.join(RELEASE_DIR, 'api'),
      env: apiEnvironment(),
      windowsHide: true,
      encoding: 'utf8',
      timeout: 15 * 60 * 1000,
    });
    migrateLog.write(`\n[${new Date().toISOString()}] attempt ${attempt}\n${result.stdout || ''}${result.stderr || ''}`);
    if (result.status === 0) {
      log('database is up to date');
      return;
    }
    log(`migrations failed (exit ${result.status}); see logs\\migrate.log - retrying in 15 s`);
    await sleep(15000);
  }
}

// ---- health + update commit --------------------------------------------------

function apiHealthy(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 4000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

async function hubHealthy() {
  const p = ports();
  if (!(await apiHealthy(p.api))) return false;
  for (const port of [p.admin, p.pos, p.kds, p.http]) {
    if (!(await portOpen(port))) return false;
  }
  return true;
}

function writeUpdateStatus(trigger, result) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      UPDATE_STATUS_FILE,
      JSON.stringify({ at: new Date().toISOString(), trigger, result, version: release.bundle }) + '\n',
    );
  } catch {
    /* status is informational */
  }
}

/** Wait until the hub answers; then confirm a pending update (or give up on it). */
async function watchHealth() {
  const startedAt = Date.now();
  for (;;) {
    await sleep(5000);
    if (await hubHealthy()) break;
    if (fs.existsSync(PENDING_FILE) && Date.now() - startedAt > PENDING_HEALTH_TIMEOUT_MS) {
      log('the updated hub did not become healthy in time - stopping so the launcher can roll back');
      await shutdown(1);
    }
  }
  log(`hub is healthy (release ${release.bundle}, api build ${release.apiBuild || 'n/a'})`);
  if (fs.existsSync(PENDING_FILE)) {
    const pending = readJson(PENDING_FILE, {});
    // Status first: once the pending mark is gone, the result is already readable.
    writeUpdateStatus(pending.trigger || 'auto', 'ok');
    fs.rmSync(PENDING_FILE, { force: true });
    log('update confirmed');
    cleanupOldVersions();
  }
}

// ---- updater -----------------------------------------------------------------

function fetchUrl(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'restaurant-os-hub' }, timeout: 60000 }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        if (redirects <= 0) return reject(new Error('too many redirects'));
        return resolve(fetchUrl(new URL(res.headers.location, url).toString(), redirects - 1));
      }
      if (status !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${status} for ${url}`));
      }
      resolve(res);
    });
    req.on('timeout', () => req.destroy(new Error('connection timed out')));
    req.on('error', reject);
  });
}

async function fetchJson(url) {
  const res = await fetchUrl(url);
  const chunks = [];
  for await (const chunk of res) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''));
}

/** Download to `dest`, checking size + sha256. Reuses a complete earlier download. */
async function downloadVerified(url, dest, sha256, size) {
  const sha = (file) =>
    new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256');
      fs.createReadStream(file).on('data', (d) => hash.update(d)).on('error', reject)
        .on('end', () => resolve(hash.digest('hex')));
    });
  if (fs.existsSync(dest) && (await sha(dest)) === sha256.toLowerCase()) return;
  const part = `${dest}.part`;
  const res = await fetchUrl(url);
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(part);
    res.setTimeout(120000, () => res.destroy(new Error('download stalled')));
    res.on('error', reject);
    out.on('error', reject).on('close', resolve);
    res.pipe(out);
  });
  if (size && fs.statSync(part).size !== size) throw new Error(`size mismatch for ${path.basename(dest)}`);
  if ((await sha(part)) !== sha256.toLowerCase()) throw new Error(`checksum mismatch for ${path.basename(dest)}`);
  fs.renameSync(part, dest);
}

async function extractInto(zip, target) {
  const tmp = `${target}.tmp`;
  fs.rmSync(tmp, { recursive: true, force: true });
  await extractZip(zip, tmp);
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(tmp, target);
}

function checkManifest(manifest) {
  const ok =
    manifest && SAFE_NAME.test(manifest.bundle || '') &&
    manifest.runtime && SAFE_NAME.test(manifest.runtime.id || '') && SAFE_NAME.test(manifest.runtime.file || '') &&
    /^[0-9a-fA-F]{64}$/.test(manifest.runtime.sha256 || '') &&
    manifest.app && SAFE_NAME.test(manifest.app.file || '') && /^[0-9a-fA-F]{64}$/.test(manifest.app.sha256 || '');
  if (!ok) throw new Error('the update manifest is not valid');
}

/** Remove releases, runtimes and downloads that are neither current nor the rollback target. */
function cleanupOldVersions() {
  const keepRelease = new Set([readText(path.join(ROOT, 'current-release.txt')), readText(path.join(ROOT, 'previous-release.txt'))]);
  // The PostgreSQL service runs from the runtime it was installed with - never remove that one.
  const keepRuntime = new Set([
    readText(path.join(ROOT, 'current-runtime.txt')),
    readText(path.join(ROOT, 'previous-runtime.txt')),
    readText(path.join(ROOT, 'pg-runtime.txt')),
  ]);
  const sweep = (dir, keep) => {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return; }
    for (const name of names) {
      if (keep.has(name)) continue;
      try { fs.rmSync(path.join(dir, name), { recursive: true, force: true }); } catch { /* in use */ }
    }
  };
  sweep(path.join(ROOT, 'releases'), keepRelease);
  sweep(path.join(ROOT, 'runtime'), keepRuntime);
  sweep(path.join(ROOT, 'downloads'), new Set());
}

let updating = false;
async function runUpdate(trigger) {
  if (updating) return;
  updating = true;
  try {
    const manifestUrl = settings().EDGE_WIN_MANIFEST_URL || DEFAULT_MANIFEST_URL;
    log(`checking for updates (${trigger})`);
    let manifest;
    try {
      manifest = await fetchJson(manifestUrl);
      checkManifest(manifest);
    } catch (err) {
      log(`could not check for updates (offline?): ${err.message}`);
      writeUpdateStatus(trigger, 'pull-failed');
      return;
    }
    if (manifest.bundle === release.bundle) {
      log('up to date');
      writeUpdateStatus(trigger, 'ok');
      return;
    }

    log(`downloading release ${manifest.bundle} ...`);
    const downloads = path.join(ROOT, 'downloads');
    fs.mkdirSync(downloads, { recursive: true });
    const runtimeDir = path.join(ROOT, 'runtime', manifest.runtime.id);
    const releaseDir = path.join(ROOT, 'releases', manifest.bundle);
    try {
      if (!fs.existsSync(path.join(runtimeDir, 'node', 'node.exe'))) {
        const zip = path.join(downloads, manifest.runtime.file);
        await downloadVerified(new URL(manifest.runtime.file, manifestUrl).toString(), zip, manifest.runtime.sha256, manifest.runtime.size);
        await extractInto(zip, runtimeDir);
      }
      const zip = path.join(downloads, manifest.app.file);
      await downloadVerified(new URL(manifest.app.file, manifestUrl).toString(), zip, manifest.app.sha256, manifest.app.size);
      await extractInto(zip, releaseDir);
      if (!fs.existsSync(path.join(releaseDir, 'hub', 'supervisor.cjs'))) {
        throw new Error('the downloaded release is incomplete');
      }
    } catch (err) {
      writeUpdateStatus(trigger, 'pull-failed');
      log(`update download failed: ${err.message} - will retry`);
      return;
    }

    // Switch: remember where to roll back to, mark the update as unconfirmed, then
    // exit - hub-run.ps1 starts the new release (and rolls back if it never gets healthy).
    const cur = (name) => path.join(ROOT, `current-${name}.txt`);
    fs.copyFileSync(cur('release'), path.join(ROOT, 'previous-release.txt'));
    fs.copyFileSync(cur('runtime'), path.join(ROOT, 'previous-runtime.txt'));
    fs.writeFileSync(PENDING_FILE, JSON.stringify({ release: manifest.bundle, trigger, attempts: 0 }) + '\n');
    fs.writeFileSync(cur('runtime'), manifest.runtime.id + '\n');
    fs.writeFileSync(cur('release'), manifest.bundle + '\n');
    log(`release ${manifest.bundle} is ready - restarting into it`);
    await shutdown(0);
  } finally {
    updating = false;
  }
}

function startUpdater() {
  let last = Date.now(); // first automatic check one interval after boot
  setInterval(() => {
    const vars = settings();
    const auto = (vars.EDGE_AUTO_UPDATE || 'true').toLowerCase() !== 'false';
    const intervalMs = Math.max(5, Number(vars.EDGE_AUTO_UPDATE_MINUTES) || 15) * 60 * 1000;
    if (fs.existsSync(UPDATE_REQUEST_FILE)) {
      fs.rmSync(UPDATE_REQUEST_FILE, { force: true });
      last = Date.now();
      void runUpdate('manual');
    } else if (auto && Date.now() - last >= intervalMs) {
      last = Date.now();
      void runUpdate('auto');
    }
  }, 30000);
}

// ---- lifecycle ---------------------------------------------------------------

let children = [];
let shuttingDown = false;
async function shutdown(code) {
  if (shuttingDown) return new Promise(() => {});
  shuttingDown = true;
  log('stopping the hub processes ...');
  await Promise.all(children.map((c) => c.stop()));
  process.exit(code);
}

/** Keep the launcher + control scripts at the root in step with this release. */
function refreshRootScripts() {
  const src = path.join(__dirname, 'root');
  let names = [];
  try { names = fs.readdirSync(src); } catch { return; }
  for (const name of names) {
    try {
      const from = fs.readFileSync(path.join(src, name));
      const to = path.join(ROOT, name);
      if (!fs.existsSync(to) || !fs.readFileSync(to).equals(from)) fs.writeFileSync(to, from);
    } catch (err) {
      log(`could not refresh ${name}: ${err.message}`);
    }
  }
}

async function main() {
  log(`RestaurantOS hub supervisor starting - release ${release.bundle}, root ${ROOT}`);
  fs.mkdirSync(path.join(DATA_DIR, 'media'), { recursive: true });
  refreshRootScripts();
  if (!fs.existsSync(IDENTITY_FILE) && !settings().EDGE_NODE_ID) {
    log('no pairing identity yet - the API will start in SETUP MODE');
  }
  await migrate();
  children = buildChildren();
  for (const child of children) child.start();
  startUpdater();
  await watchHealth();
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(signal, () => void shutdown(0));
process.on('uncaughtException', (err) => log(`supervisor error: ${err.stack || err.message}`));
process.on('unhandledRejection', (err) => log(`supervisor error: ${(err && err.stack) || err}`));

main().catch((err) => {
  log(`supervisor failed: ${err.stack || err.message}`);
  process.exit(1);
});
