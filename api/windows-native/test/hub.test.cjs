'use strict';
/**
 * HUB-NATIVE - tests for the Windows hub scripts. They run on any OS:
 *
 *   node --test api/windows-native/test/
 *
 * The supervisor test builds a throw-away hub folder with stand-in apps (tiny
 * http servers) and drives the real supervisor through start -> pairing restart
 * -> update -> confirmation.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const HUB = path.join(__dirname, '..', 'hub');
const COMPOSE = path.join(__dirname, '..', '..', 'docker-compose.edge.yml');
const { extractZip } = require(path.join(HUB, 'unzip.cjs'));
const { extractApiEnv, resolveApiEnv, parseEnvFile } = require(path.join(HUB, 'api-env.cjs'));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmpDir = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `hub-${name}-`));
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** Stop a process AND its children (Windows does not do that on a plain kill). */
function killTree(proc) {
  if (proc.exitCode !== null || proc.signalCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    proc.kill();
  }
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function waitFor(check, what, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(150);
  }
}

function get(port, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: urlPath, headers }, (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () =>
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }),
        );
      })
      .on('error', reject);
  });
}

/** Minimal zip writer (stored/deflated, optional zip64 records) for the tests. */
function makeZip(files, { zip64 = false } = {}) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, content, store] of files) {
    const nameBuf = Buffer.from(name);
    const isDir = name.endsWith('/');
    const data = isDir ? Buffer.alloc(0) : Buffer.from(content);
    const method = isDir || store ? 0 : 8;
    const comp = method === 8 ? zlib.deflateRawSync(data) : data;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(zip64 ? 45 : 20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, comp);

    const extra = zip64 ? Buffer.alloc(28) : Buffer.alloc(0);
    if (zip64) {
      extra.writeUInt16LE(0x0001, 0);
      extra.writeUInt16LE(24, 2);
      extra.writeBigUInt64LE(BigInt(data.length), 4);
      extra.writeBigUInt64LE(BigInt(comp.length), 12);
      extra.writeBigUInt64LE(BigInt(offset), 20);
    }
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(zip64 ? 0xffffffff : comp.length, 20);
    cd.writeUInt32LE(zip64 ? 0xffffffff : data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(extra.length, 30);
    cd.writeUInt32LE(zip64 ? 0xffffffff : offset, 42);
    central.push(cd, nameBuf, extra);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cdBuf = Buffer.concat(central);
  const tail = [];
  if (zip64) {
    const rec = Buffer.alloc(56);
    rec.writeUInt32LE(0x06064b50, 0);
    rec.writeBigUInt64LE(44n, 4);
    rec.writeBigUInt64LE(BigInt(files.length), 24);
    rec.writeBigUInt64LE(BigInt(files.length), 32);
    rec.writeBigUInt64LE(BigInt(cdBuf.length), 40);
    rec.writeBigUInt64LE(BigInt(offset), 48);
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0);
    loc.writeBigUInt64LE(BigInt(offset + cdBuf.length), 8);
    loc.writeUInt32LE(1, 16);
    tail.push(rec, loc);
  }
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(zip64 ? 0xffff : files.length, 8);
  eocd.writeUInt16LE(zip64 ? 0xffff : files.length, 10);
  eocd.writeUInt32LE(zip64 ? 0xffffffff : cdBuf.length, 12);
  eocd.writeUInt32LE(zip64 ? 0xffffffff : offset, 16);
  return Buffer.concat([...parts, cdBuf, ...tail, eocd]);
}

// ---- unzip -------------------------------------------------------------------

test('unzip extracts stored, deflated, nested and large entries', async () => {
  const dir = tmpDir('unzip');
  const big = crypto.randomBytes(17 * 1024 * 1024); // incompressible -> streamed path
  const files = [
    ['a.txt', 'hello'],
    ['empty.txt', ''],
    ['dir/', ''],
    ['dir/sub/deep.json', JSON.stringify({ ok: true }).repeat(500)],
    ['stored.bin', Buffer.from([1, 2, 3, 4]), true],
    ['big.bin', big],
  ];
  for (const zip64 of [false, true]) {
    const zip = path.join(dir, `t-${zip64}.zip`);
    const out = path.join(dir, `out-${zip64}`);
    fs.writeFileSync(zip, makeZip(files, { zip64 }));
    assert.strictEqual(await extractZip(zip, out), 5);
    assert.strictEqual(fs.readFileSync(path.join(out, 'a.txt'), 'utf8'), 'hello');
    assert.strictEqual(fs.statSync(path.join(out, 'empty.txt')).size, 0);
    assert.ok(fs.statSync(path.join(out, 'dir')).isDirectory());
    assert.strictEqual(fs.readFileSync(path.join(out, 'dir/sub/deep.json'), 'utf8').length, 11 * 500);
    assert.deepStrictEqual([...fs.readFileSync(path.join(out, 'stored.bin'))], [1, 2, 3, 4]);
    assert.strictEqual(sha256(fs.readFileSync(path.join(out, 'big.bin'))), sha256(big));
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('unzip refuses paths that escape the destination', async () => {
  const dir = tmpDir('slip');
  for (const name of ['../evil.txt', 'a/../../evil.txt', '/abs.txt', 'C:/abs.txt']) {
    const zip = path.join(dir, 'bad.zip');
    fs.writeFileSync(zip, makeZip([[name, 'x']]));
    await assert.rejects(extractZip(zip, path.join(dir, 'out')), /Unsafe path/);
  }
  assert.ok(!fs.existsSync(path.join(dir, 'evil.txt')));
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---- api environment ---------------------------------------------------------

test('api environment follows docker-compose.edge.yml', () => {
  const pairs = extractApiEnv(fs.readFileSync(COMPOSE, 'utf8'));
  const keys = pairs.map(([k]) => k);
  for (const k of ['APP_MODE', 'DATABASE_URL', 'JWT_ACCESS_SECRET', 'EDGE_IDENTITY_PATH', 'TRUST_PROXY', 'FISCAL_CONFIG_BACKEND']) {
    assert.ok(keys.includes(k), `${k} should come from the compose file`);
  }
  assert.ok(!keys.includes('POSTGRES_USER'), 'must not read the postgres service block');
  const env = resolveApiEnv(pairs, { JWT_ACCESS_SECRET: 'secret', PORT: '', EDGE_FISCAL_CONFIG_BACKEND: 'ENV' });
  assert.strictEqual(env.APP_MODE, 'EDGE');
  assert.strictEqual(env.PORT, '3001'); // empty -> default, like compose `:-`
  assert.strictEqual(env.JWT_ACCESS_SECRET, 'secret');
  assert.strictEqual(env.EDGE_ORG_ID, ''); // blank until paired
  assert.strictEqual(env.FISCAL_CONFIG_BACKEND, 'ENV');
});

test('env files: comments, quotes and blanks', () => {
  assert.deepStrictEqual(parseEnvFile("# c\nA=1\n B = two words \nURL='https://x/y?a=b'\nEMPTY=\n"), {
    A: '1',
    B: 'two words',
    URL: 'https://x/y?a=b',
    EMPTY: '',
  });
});

// ---- proxy -------------------------------------------------------------------

test('proxy routes like the edge nginx config', async (t) => {
  const upstreamPorts = {};
  const servers = [];
  for (const name of ['api', 'admin', 'pos', 'kds']) {
    const server = http.createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ name, url: req.url, method: req.method, headers: req.headers }));
    });
    server.on('upgrade', (req, socket) => {
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
      socket.write(`up:${name}:${req.url}:${req.headers['x-forwarded-for']}`);
      socket.on('data', (d) => socket.write(`echo:${d}`));
      socket.on('error', () => {});
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    upstreamPorts[name] = server.address().port;
    servers.push(server);
  }
  const deadPort = await freePort();
  const port = await freePort();
  const proxy = spawn(process.execPath, [path.join(HUB, 'proxy.cjs')], {
    env: {
      ...process.env,
      HTTP_PORT: String(port),
      HUB_PROXY_HOST: '127.0.0.1',
      HUB_API_PORT: String(upstreamPorts.api),
      HUB_ADMIN_PORT: String(upstreamPorts.admin),
      HUB_POS_PORT: String(upstreamPorts.pos),
      HUB_KDS_PORT: String(deadPort), // kds is "down"
    },
    stdio: 'ignore',
  });
  t.after(() => {
    killTree(proxy);
    servers.forEach((s) => s.closeAllConnections && s.closeAllConnections());
    servers.forEach((s) => s.close());
  });
  await waitFor(() => get(port, '/nothing').then(() => true, () => false), 'proxy to listen');

  const json = async (p, headers) => JSON.parse((await get(port, p, headers)).body);

  let res = await get(port, '/');
  assert.deepStrictEqual([res.status, res.headers.location], [302, '/pos']);
  res = await get(port, '/res');
  assert.deepStrictEqual([res.status, res.headers.location], [302, '/pos']);
  assert.strictEqual((await get(port, '/res/kds/x')).headers.location, '/kitchen');
  assert.strictEqual((await get(port, '/res/admin')).status, 301);
  assert.strictEqual((await get(port, '/unknown')).status, 404);

  let r = await json('/pos/orders?x=1');
  assert.deepStrictEqual([r.name, r.url], ['pos', '/pos/orders?x=1']);
  r = await json('/admin/_next/static/a.js');
  assert.deepStrictEqual([r.name, r.url], ['admin', '/admin/_next/static/a.js']);
  r = await json('/api/orders?limit=5');
  assert.deepStrictEqual([r.name, r.url], ['api', '/orders?limit=5']);
  r = await json('/res/api/edge/info');
  assert.deepStrictEqual([r.name, r.url], ['api', '/edge/info']);
  r = await json('/setup/pair');
  assert.deepStrictEqual([r.name, r.url], ['api', '/setup/pair']);
  r = await json('/res/socket.io/?EIO=4&transport=polling');
  assert.deepStrictEqual([r.name, r.url], ['api', '/socket.io/?EIO=4&transport=polling']);

  // Forwarding headers: Host kept, client IP appended to X-Forwarded-For.
  r = await json('/api/x', { host: 'hub.local', 'x-forwarded-for': '10.0.0.9' });
  assert.strictEqual(r.headers.host, 'hub.local');
  assert.strictEqual(r.headers['x-forwarded-for'], '10.0.0.9, 127.0.0.1');
  assert.strictEqual(r.headers['x-real-ip'], '127.0.0.1');
  assert.strictEqual(r.headers['x-forwarded-proto'], 'http');

  // An app that is down: a self-reloading page for browsers, plain 502 otherwise.
  const down = await get(port, '/kitchen', { accept: 'text/html' });
  assert.strictEqual(down.status, 502);
  assert.match(down.body, /starting/);
  assert.strictEqual((await get(port, '/kitchen')).body, 'Bad gateway');

  // Request bodies are passed through.
  const posted = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/echo', method: 'POST' }, (resp) => {
      let body = '';
      resp.on('data', (d) => (body += d));
      resp.on('end', () => resolve(JSON.parse(body)));
    });
    req.on('error', reject);
    req.end('x'.repeat(100000));
  });
  assert.strictEqual(posted.method, 'POST');
  assert.strictEqual(posted.headers['content-length'], '100000');

  // Websocket upgrade is piped both ways, with the /res prefix removed.
  const upgraded = await new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => {
      socket.write(
        'GET /res/socket.io/?EIO=4&transport=websocket HTTP/1.1\r\nHost: hub\r\n' +
          'Connection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
      );
    });
    let seen = '';
    let pinged = false;
    const timer = setTimeout(() => reject(new Error(`no upgrade reply, got: ${seen}`)), 5000);
    socket.on('data', (d) => {
      seen += d;
      if (seen.includes('up:api') && !pinged) {
        pinged = true;
        socket.write('ping');
      }
      if (seen.includes('echo:ping')) {
        clearTimeout(timer);
        socket.destroy();
        resolve(seen);
      }
    });
    socket.on('error', reject);
  });
  assert.match(upgraded, /101 Switching Protocols/);
  assert.match(upgraded, /up:api:\/socket\.io\/\?EIO=4&transport=websocket:127\.0\.0\.1/);
});

// ---- supervisor --------------------------------------------------------------

/** A stand-in app: answers every request; the "api" also handles /pair. */
const FAKE_APP = `
const http = require('http'), fs = require('fs');
http.createServer((req, res) => {
  if (req.url === '/pair') {
    fs.writeFileSync(process.env.EDGE_IDENTITY_PATH, "EDGE_NODE_ID=node-42\\nCLOUD_URL='https://cloud.test/api'\\n");
    res.end('paired');
    setTimeout(() => process.exit(0), 100);
    return;
  }
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ name: FAKE_NAME, release: FAKE_RELEASE, url: req.url, env: {
    APP_MODE: process.env.APP_MODE, APP_BUILD: process.env.APP_BUILD, DATABASE_URL: process.env.DATABASE_URL,
    EDGE_NODE_ID: process.env.EDGE_NODE_ID, CLOUD_URL: process.env.CLOUD_URL, MEDIA_DEV_DIR: process.env.MEDIA_DEV_DIR,
    JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET, HOSTNAME: process.env.HOSTNAME } }));
}).listen(Number(process.env.PORT), '127.0.0.1');
`;
const fakeApp = (name, bundle) =>
  `const FAKE_NAME = ${JSON.stringify(name)}, FAKE_RELEASE = ${JSON.stringify(bundle)};${FAKE_APP}`;
const FAKE_PRISMA =
  "require('fs').appendFileSync(require('path').join(process.env.EDGE_IDENTITY_PATH, '..', 'migrated.txt'), " +
  "process.argv.slice(2).join(' ') + ' ' + process.env.DATABASE_URL + '\\n');";

function releaseFiles(bundle) {
  const files = [
    ['release.json', JSON.stringify({ bundle, apiBuild: `api-${bundle}`, runtime: 'rt1' })],
    ['api-env.json', JSON.stringify(extractApiEnv(fs.readFileSync(COMPOSE, 'utf8')))],
    ['api/dist/main.js', fakeApp('api', bundle)],
    ['api/prisma-cli/node_modules/prisma/build/index.js', FAKE_PRISMA],
  ];
  for (const app of ['admin', 'pos', 'kds']) files.push([`${app}/server.js`, fakeApp(app, bundle)]);
  for (const name of fs.readdirSync(HUB)) {
    const full = path.join(HUB, name);
    if (fs.statSync(full).isFile()) files.push([`hub/${name}`, fs.readFileSync(full)]);
  }
  files.push(['hub/root/marker.txt', `from ${bundle}`]);
  return files;
}

test('supervisor: start, pairing restart, update and confirmation', { timeout: 150000 }, async (t) => {
  const root = tmpDir('root');
  const apiPort = await freePort();
  const httpPort = await freePort();
  const pgPort = await freePort();
  const manifestPort = await freePort();

  // Installed state: release r1 on runtime rt1.
  for (const [name, content] of releaseFiles('r1')) {
    const file = path.join(root, 'releases', 'r1', name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  fs.mkdirSync(path.join(root, 'runtime', 'rt1', 'node'), { recursive: true });
  fs.writeFileSync(path.join(root, 'runtime', 'rt1', 'node', 'node.exe'), '');
  fs.mkdirSync(path.join(root, 'releases', 'stale'), { recursive: true });
  fs.writeFileSync(path.join(root, 'current-release.txt'), 'r1\n');
  fs.writeFileSync(path.join(root, 'current-runtime.txt'), 'rt1\n');
  fs.writeFileSync(path.join(root, 'pg-runtime.txt'), 'rt1\n');
  fs.writeFileSync(
    path.join(root, '.env.edge'),
    [
      `PORT=${apiPort}`,
      `HTTP_PORT=${httpPort}`,
      `EDGE_PG_PORT=${pgPort}`,
      'EDGE_DB_USER=hub',
      'EDGE_DB_PASSWORD=p@ss/word',
      'EDGE_DB_NAME=hubdb',
      'JWT_ACCESS_SECRET=jwt-secret',
      'EDGE_AUTO_UPDATE=false',
      `EDGE_WIN_MANIFEST_URL=http://127.0.0.1:${manifestPort}/hub-windows.json`,
      'MEDIA_DEV_DIR=/data/media',
      '',
    ].join('\n'),
  );

  // "PostgreSQL" (a listening port is all the supervisor waits for) + the update server.
  const pg = net.createServer((s) => s.destroy()).listen(pgPort, '127.0.0.1');
  const appZip = makeZip(releaseFiles('r2'));
  const manifest = {
    bundle: 'r2',
    apiBuild: 'api-r2',
    runtime: { id: 'rt1', file: 'hub-runtime-rt1.zip', sha256: '0'.repeat(64), size: 0 },
    app: { file: 'hub-app-r2.zip', sha256: sha256(appZip), size: appZip.length },
  };
  let badChecksum = true;
  const updates = http
    .createServer((req, res) => {
      if (req.url === '/hub-windows.json') {
        const m = JSON.parse(JSON.stringify(manifest));
        if (badChecksum) m.app.sha256 = 'f'.repeat(64);
        return res.end(JSON.stringify(m));
      }
      if (req.url === '/hub-app-r2.zip') return res.end(appZip);
      res.statusCode = 404;
      return res.end();
    })
    .listen(manifestPort, '127.0.0.1');

  const running = [];
  const startSupervisor = (bundle) => {
    const proc = spawn(process.execPath, [path.join(root, 'releases', bundle, 'hub', 'supervisor.cjs')], {
      env: { ...process.env, HUB_ROOT: root },
      stdio: 'ignore',
    });
    proc.exited = new Promise((resolve) => proc.on('exit', resolve));
    running.push(proc);
    return proc;
  };
  t.after(async () => {
    for (const p of running) killTree(p);
    await Promise.all(running.map((p) => p.exited));
    pg.close();
    updates.closeAllConnections && updates.closeAllConnections();
    updates.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const viaProxy = (p) =>
    get(httpPort, p).then(
      (r) => (r.status === 200 ? JSON.parse(r.body) : null),
      () => null,
    );
  const hubLog = () => fs.readFileSync(path.join(root, 'logs', 'hub.log'), 'utf8');
  const dataFile = (name) => path.join(root, 'data', 'edge', name);
  // The supervisor is another process: wait for the state, never assume it is there yet.
  const updateStatus = (result) =>
    waitFor(() => {
      try {
        const s = JSON.parse(fs.readFileSync(dataFile('update-status.json'), 'utf8'));
        return s.result === result ? s : null;
      } catch {
        return null;
      }
    }, `update status "${result}"`);
  const rootText = (name) => fs.readFileSync(path.join(root, name), 'utf8').trim();

  // If anything below fails, show what the supervisor logged - that is the evidence.
  const fail = (err) => {
    try { console.error('--- hub.log ---\n' + hubLog().split('\n').slice(-60).join('\n')); } catch { /* no log yet */ }
    throw err;
  };
  try {
    await scenario();
  } catch (err) {
    fail(err);
  }

  async function scenario() {
  // --- start ---
  const sup1 = startSupervisor('r1');
  const info = await waitFor(() => viaProxy('/api/whoami'), 'the hub to answer through the proxy');
  assert.deepStrictEqual([info.name, info.release, info.url], ['api', 'r1', '/whoami']);
  assert.strictEqual(info.env.APP_MODE, 'EDGE');
  assert.strictEqual(info.env.APP_BUILD, 'api-r1');
  assert.strictEqual(info.env.JWT_ACCESS_SECRET, 'jwt-secret');
  assert.strictEqual(info.env.DATABASE_URL, `postgresql://hub:p%40ss%2Fword@127.0.0.1:${pgPort}/hubdb?schema=public`);
  assert.strictEqual(info.env.MEDIA_DEV_DIR, path.join(root, 'data', 'edge', 'media')); // not the container path
  assert.strictEqual(info.env.EDGE_NODE_ID, '');
  for (const [prefix, name] of [['/pos', 'pos'], ['/admin', 'admin'], ['/kitchen', 'kds']]) {
    const app = await waitFor(() => viaProxy(`${prefix}/x`), `${name} through the proxy`);
    assert.strictEqual(app.name, name);
    assert.strictEqual(app.env.HOSTNAME, '127.0.0.1');
  }
  assert.match(fs.readFileSync(dataFile('migrated.txt'), 'utf8'), /^migrate deploy postgresql:\/\/hub:/);
  assert.strictEqual(rootText('marker.txt'), 'from r1'); // root scripts refreshed from the release
  await waitFor(() => hubLog().includes('hub is healthy'), 'the health check');

  // --- pairing: the API writes its identity and exits; it must come back with it ---
  await get(httpPort, '/api/pair');
  const paired = await waitFor(
    () => viaProxy('/api/whoami').then((r) => (r && r.env.EDGE_NODE_ID === 'node-42' ? r : null)),
    'the API to restart with the pairing identity',
  );
  assert.strictEqual(paired.env.CLOUD_URL, 'https://cloud.test/api');

  // --- update with a wrong checksum: refused, the hub keeps running r1 ---
  fs.writeFileSync(dataFile('update-request'), new Date().toISOString());
  await waitFor(() => hubLog().includes('checksum mismatch'), 'the bad download to be refused', 60000);
  await updateStatus('pull-failed');
  assert.strictEqual(rootText('current-release.txt'), 'r1');
  assert.ok(!fs.existsSync(path.join(root, 'releases', 'r2')));
  assert.strictEqual((await viaProxy('/api/whoami')).release, 'r1');

  // --- real update: the supervisor stages r2, switches and exits cleanly ---
  badChecksum = false;
  fs.writeFileSync(dataFile('update-request'), new Date().toISOString());
  assert.strictEqual(await Promise.race([sup1.exited, sleep(60000).then(() => 'timeout')]), 0);
  assert.strictEqual(rootText('current-release.txt'), 'r2');
  assert.strictEqual(rootText('previous-release.txt'), 'r1');
  const pending = JSON.parse(rootText('pending-update.json'));
  assert.deepStrictEqual([pending.release, pending.trigger], ['r2', 'manual']);
  await waitFor(() => get(httpPort, '/').then(() => false, () => true), 'the old processes to stop');

  // --- the launcher starts r2: it confirms the update and tidies up ---
  startSupervisor('r2');
  const updated = await waitFor(() => viaProxy('/api/whoami'), 'the updated hub');
  assert.deepStrictEqual(
    [updated.release, updated.env.APP_BUILD, updated.env.EDGE_NODE_ID],
    ['r2', 'api-r2', 'node-42'],
  );
  await waitFor(() => !fs.existsSync(path.join(root, 'pending-update.json')), 'the update to be confirmed');
  const status = await updateStatus('ok');
  assert.deepStrictEqual([status.result, status.trigger, status.version], ['ok', 'manual', 'r2']);
  await waitFor(() => !fs.existsSync(path.join(root, 'releases', 'stale')), 'old releases to be removed');
  assert.ok(fs.existsSync(path.join(root, 'releases', 'r1')), 'the rollback target is kept');
  assert.ok(fs.existsSync(path.join(root, 'runtime', 'rt1')), 'the runtime in use is kept');
  assert.strictEqual(rootText('marker.txt'), 'from r2');
  }
});
