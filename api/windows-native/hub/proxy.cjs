'use strict';
/**
 * HUB-NATIVE - the hub's LAN reverse proxy (replaces the edge-proxy nginx image).
 *
 * Same routing as api/edge-proxy/nginx.conf - keep the two in step:
 *   /admin, /pos, /kitchen      -> the Next apps (full path kept; basePath baked)
 *   /api/*, /res/api/*          -> the API, prefix stripped
 *   /socket.io/, /res/socket.io -> the API (websocket upgrade)
 *   /setup*                     -> the API (hub setup + "reset this device")
 *   /, /res                     -> 302 /pos        /res/{pos,kds,admin} -> 301
 *
 * No dependencies: plain node http + a raw socket pipe for websocket upgrades.
 */
const http = require('http');
const net = require('net');

const HTTP_PORT = Number(process.env.HTTP_PORT || 80);
const HOST = process.env.HUB_PROXY_HOST || '0.0.0.0';
const UPSTREAM_HOST = '127.0.0.1';
const PORTS = {
  api: Number(process.env.HUB_API_PORT || 3001),
  admin: Number(process.env.HUB_ADMIN_PORT || 4001),
  pos: Number(process.env.HUB_POS_PORT || 4002),
  kds: Number(process.env.HUB_KDS_PORT || 4003),
};

/** Decide what to do with a request URL (path + query, exactly as received). */
function route(url) {
  const q = url.indexOf('?');
  const pathname = q < 0 ? url : url.slice(0, q);
  const query = q < 0 ? '' : url.slice(q);

  if (pathname === '/' || pathname === '/res') return { redirect: 302, location: '/pos' };

  // Prefix locations win over the regex ones below (nginx `^~`).
  if (pathname.startsWith('/res/pos')) return { redirect: 301, location: '/pos' };
  if (pathname.startsWith('/res/kds')) return { redirect: 301, location: '/kitchen' };
  if (pathname.startsWith('/res/admin')) return { redirect: 301, location: '/admin' };
  if (pathname.startsWith('/admin')) return { port: PORTS.admin, path: url };
  if (pathname.startsWith('/pos')) return { port: PORTS.pos, path: url };
  if (pathname.startsWith('/kitchen')) return { port: PORTS.kds, path: url };

  let m = /^(?:\/res)?(\/socket\.io\/.*)$/.exec(pathname);
  if (m) return { port: PORTS.api, path: m[1] + query, realtime: true };
  m = /^(?:\/res)?\/api(\/.*)$/.exec(pathname);
  if (m) return { port: PORTS.api, path: m[1] + query };
  if (pathname.startsWith('/setup')) return { port: PORTS.api, path: url };

  return { status: 404 };
}

function clientIp(req) {
  const addr = req.socket.remoteAddress || '';
  return addr.startsWith('::ffff:') ? addr.slice(7) : addr;
}

/** Forwarding headers, same as the nginx config (Host is kept as received). */
function forwardHeaders(req) {
  const headers = { ...req.headers };
  const ip = clientIp(req);
  const prior = req.headers['x-forwarded-for'];
  headers['x-real-ip'] = ip;
  headers['x-forwarded-for'] = prior ? `${prior}, ${ip}` : ip;
  headers['x-forwarded-proto'] = 'http';
  return headers;
}

const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });

const STARTING_PAGE =
  '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="3">' +
  '<title>ArtRestOS hub</title><body style="font-family:sans-serif;padding:2rem">' +
  '<h2>The hub is starting...</h2><p>This page reloads by itself.</p></body>';

function handleRequest(req, res) {
  const r = route(req.url || '/');
  if (r.redirect) {
    res.writeHead(r.redirect, { Location: r.location, 'Content-Length': 0 });
    res.end();
    return;
  }
  if (r.status) {
    res.writeHead(r.status, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }

  const headers = forwardHeaders(req);
  delete headers.connection; // hop-by-hop; the upstream agent manages its own
  const upstream = http.request(
    { host: UPSTREAM_HOST, port: r.port, method: req.method, path: r.path, headers, agent },
    (up) => {
      res.writeHead(up.statusCode || 502, up.statusMessage, up.headers);
      up.pipe(res);
      up.on('error', () => res.destroy());
    },
  );
  // Long-polling (socket.io) holds a request open; never time those out early.
  upstream.setTimeout(r.realtime ? 600000 : 120000, () => upstream.destroy(new Error('timeout')));
  upstream.on('error', () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const wantsHtml = String(req.headers.accept || '').includes('text/html');
    res.writeHead(502, { 'Content-Type': wantsHtml ? 'text/html' : 'text/plain' });
    res.end(wantsHtml ? STARTING_PAGE : 'Bad gateway');
  });
  req.on('aborted', () => upstream.destroy());
  res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
}

function handleUpgrade(req, socket, head) {
  const r = route(req.url || '/');
  if (!r.port) {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    return;
  }
  const headers = forwardHeaders(req);
  const up = net.connect(r.port, UPSTREAM_HOST, () => {
    let raw = `${req.method} ${r.path} HTTP/1.1\r\n`;
    for (const [name, value] of Object.entries(headers)) {
      for (const v of Array.isArray(value) ? value : [value]) raw += `${name}: ${v}\r\n`;
    }
    up.write(raw + '\r\n');
    if (head && head.length) up.write(head);
    up.pipe(socket);
    socket.pipe(up);
  });
  up.setNoDelay(true);
  socket.setNoDelay(true);
  socket.setTimeout(0);
  up.on('error', () => socket.destroy());
  socket.on('error', () => up.destroy());
  up.on('close', () => socket.destroy());
  socket.on('close', () => up.destroy());
}

function start() {
  const server = http.createServer(handleRequest);
  server.on('upgrade', handleUpgrade);
  server.on('clientError', (_err, socket) => socket.destroy());
  server.keepAliveTimeout = 65000;
  server.requestTimeout = 0; // uploads and long-polls are not cut off
  server.listen(HTTP_PORT, HOST, () => {
    console.log(`[proxy] listening on ${HOST}:${HTTP_PORT} -> api:${PORTS.api} admin:${PORTS.admin} pos:${PORTS.pos} kds:${PORTS.kds}`);
  });
  server.on('error', (err) => {
    console.error(`[proxy] cannot listen on port ${HTTP_PORT}: ${err.message}`);
    process.exit(1);
  });
  return server;
}

module.exports = { route, start };

if (require.main === module) start();
