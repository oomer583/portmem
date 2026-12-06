'use strict';
// MCP over Streamable HTTP, for remote clients (ChatGPT, Gemini, Grok custom connectors)
// reached through a tunnel such as ngrok. Plain JSON responses; no SSE stream is needed
// because PortMem never pushes messages to the client.
//
// A secret token is required. Clients that can send headers use "Authorization: Bearer <token>";
// clients that only take a URL use https://host/mcp/<token>.
//
// With `forward`, PortMem shares one tunnel with another server: requests under /portmem/ are
// answered here, everything else is streamed unchanged to the other server (e.g. an existing MCP).

const http = require('http');
const crypto = require('crypto');
const { Store } = require('../store');
const { makeTools, handle } = require('./tools');

const MAX_BODY = 1024 * 1024;

function sameSecret(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

function proxy(req, res, target, log) {
  const t = new URL(target);
  const up = http.request({
    hostname: t.hostname, port: t.port || 80, method: req.method, path: req.url,
    headers: { ...req.headers, host: req.headers.host },
  }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', (e) => {
    log('forward failed: ' + e.message);
    if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end('Upstream server is not reachable'); }
    else res.destroy();
  });
  req.pipe(up);
  res.on('close', () => up.destroy());
}

function createHttpServer(packFile, { token, forward, log = () => {} } = {}) {
  if (!token || token.length < 24) throw new Error('A token of at least 24 characters is required');
  const tools = makeTools(new Store(packFile));
  const sessions = new Set();

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const base = forward ? '/portmem' : '';
    if (forward && url.pathname !== base && !url.pathname.startsWith(base + '/')) return proxy(req, res, forward, log);
    const pathname = url.pathname.slice(base.length) || '/';
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version',
      'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
      'Access-Control-Expose-Headers': 'Mcp-Session-Id',
    };
    const send = (status, body, extra = {}) => {
      res.writeHead(status, { ...cors, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra });
      res.end(body !== undefined ? JSON.stringify(body) : undefined);
    };

    if (req.method === 'OPTIONS') return send(204);
    if (pathname === '/health') return send(200, { ok: true, name: 'portmem' });

    const parts = pathname.split('/').filter(Boolean);
    if (parts[0] !== 'mcp' || parts.length > 2) return send(404, { error: 'not found' });
    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
    if (!sameSecret(parts[1] || (bearer && bearer[1]), token)) {
      log('rejected request without a valid token from ' + (req.headers['x-forwarded-for'] || req.socket.remoteAddress));
      return send(401, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized' } }, { 'WWW-Authenticate': 'Bearer' });
    }

    if (req.method === 'GET') return send(405, undefined, { Allow: 'POST, DELETE' }); // no server-initiated stream
    if (req.method === 'DELETE') { sessions.delete(req.headers['mcp-session-id']); return send(200, {}); }
    if (req.method !== 'POST') return send(405, undefined, { Allow: 'POST, DELETE' });

    let raw = '';
    let tooBig = false;
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > MAX_BODY) { tooBig = true; break; }
    }
    if (tooBig) return send(413, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } });

    let msg;
    try { msg = JSON.parse(raw); } catch {
      return send(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }

    const batch = Array.isArray(msg);
    const results = [];
    let sessionId;
    for (const m of batch ? msg : [msg]) {
      if (m && m.method === 'initialize' && m.id !== undefined) {
        sessionId = crypto.randomUUID();
        sessions.add(sessionId);
      }
      const r = await handle(tools, m);
      if (r) results.push(r);
      if (m && m.method === 'tools/call') log('tools/call ' + (m.params && m.params.name));
    }
    const extra = sessionId ? { 'Mcp-Session-Id': sessionId } : {};
    if (!results.length) return send(202, undefined, extra); // only notifications
    return send(200, batch ? results : results[0], extra);
  });
}

function serveHttp(packFile, { port = 8787, host = '127.0.0.1', token, forward } = {}) {
  let generated = false;
  if (!token) { token = crypto.randomBytes(24).toString('base64url'); generated = true; }
  const log = (s) => console.error(new Date().toISOString() + ' ' + s);
  const server = createHttpServer(packFile, { token, forward, log });
  server.listen(port, host, () => {
    const base = forward ? '/portmem' : '';
    console.error('PortMem MCP over HTTP on http://' + host + ':' + port + base + '/mcp');
    if (forward) console.error('Everything outside ' + base + '/ is forwarded to ' + forward);
    if (generated) console.error('Token (keep it secret; set PORTMEM_TOKEN to reuse it): ' + token);
    console.error('For clients that only take a URL: https://<your-tunnel>' + base + '/mcp/<token>');
  });
  return server;
}

module.exports = { createHttpServer, serveHttp };
