'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHttpServer } = require('../src/mcp/http');
const { fromOctoArms } = require('../src/adapters/octo-arms');

const TOKEN = 'test-token-0123456789abcdefghij';
const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'octo-memory.sample.json'), 'utf8'));

async function start() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-http-'));
  const file = path.join(dir, 'pack.json');
  fs.writeFileSync(file, JSON.stringify(fromOctoArms(sample).pack));
  const server = createHttpServer(file, { token: TOKEN });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  return { server, base };
}

const rpc = (base, body, { auth = 'Bearer ' + TOKEN, pathSuffix = '' } = {}) => fetch(base + '/mcp' + pathSuffix, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(auth ? { Authorization: auth } : {}) },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('http: rejects missing or wrong token', async () => {
  const { server, base } = await start();
  try {
    assert.strictEqual((await rpc(base, { jsonrpc: '2.0', id: 1, method: 'ping' }, { auth: null })).status, 401);
    assert.strictEqual((await rpc(base, { jsonrpc: '2.0', id: 1, method: 'ping' }, { auth: 'Bearer wrong' })).status, 401);
    assert.strictEqual((await rpc(base, { jsonrpc: '2.0', id: 1, method: 'ping' }, { auth: null, pathSuffix: '/wrong' })).status, 401);
    assert.strictEqual((await fetch(base + '/health')).status, 200);
  } finally { server.close(); }
});

test('http: full client session with bearer token', async () => {
  const { server, base } = await start();
  try {
    const init = await rpc(base, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    assert.strictEqual(init.status, 200);
    assert.ok(init.headers.get('mcp-session-id'));
    assert.strictEqual((await init.json()).result.serverInfo.name, 'portmem');
    assert.strictEqual((await rpc(base, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    const list = await (await rpc(base, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
    assert.strictEqual(list.result.tools.length, 5);
    const saved = await (await rpc(base, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'portmem_remember', arguments: { type: 'idea', title: 'Remote memory', summary: 'Written over HTTP.' } } })).json();
    assert.match(saved.result.content[0].text, /"saved": true/);
    const found = await (await rpc(base, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'portmem_search', arguments: { query: 'remote' } } })).json();
    assert.match(found.result.content[0].text, /Remote memory/);
  } finally { server.close(); }
});

test('http: token in the URL path works for URL-only clients', async () => {
  const { server, base } = await start();
  try {
    const r = await rpc(base, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { auth: null, pathSuffix: '/' + TOKEN });
    assert.strictEqual(r.status, 200);
  } finally { server.close(); }
});

test('http: bad JSON, GET and unknown paths', async () => {
  const { server, base } = await start();
  try {
    assert.strictEqual((await rpc(base, '{nope')).status, 400);
    assert.strictEqual((await fetch(base + '/mcp', { headers: { Authorization: 'Bearer ' + TOKEN } })).status, 405);
    assert.strictEqual((await fetch(base + '/other')).status, 404);
  } finally { server.close(); }
});

test('http: refuses to start with a short token', () => {
  assert.throws(() => createHttpServer('x.json', { token: 'short' }), /24 characters/);
});

test('http: --forward answers /portmem/ itself and streams everything else to the other server', async () => {
  const http = require('http');
  const upstream = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => body += d).on('end', () => {
      if (req.url === '/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.write('data: one\n\n');
        setTimeout(() => { res.write('data: two\n\n'); res.end(); }, 50);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'X-Upstream': 'jarvis' });
      res.end(JSON.stringify({ url: req.url, method: req.method, body, auth: req.headers.authorization || null }));
    });
  });
  await new Promise(r => upstream.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-fwd-'));
  const file = path.join(dir, 'pack.json');
  fs.writeFileSync(file, JSON.stringify(fromOctoArms(sample).pack));
  const server = createHttpServer(file, { token: TOKEN, forward: 'http://127.0.0.1:' + upstream.address().port });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const mine = await fetch(base + '/portmem/mcp/' + TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
    assert.strictEqual((await mine.json()).result.tools.length, 5);
    assert.strictEqual((await fetch(base + '/portmem/mcp')).status, 401);
    const other = await fetch(base + '/mcp?x=1', { method: 'POST', headers: { Authorization: 'Bearer jarvis-own' }, body: 'hello' });
    assert.strictEqual(other.headers.get('x-upstream'), 'jarvis');
    assert.deepStrictEqual(await other.json(), { url: '/mcp?x=1', method: 'POST', body: 'hello', auth: 'Bearer jarvis-own' });
    assert.strictEqual(await (await fetch(base + '/stream')).text(), 'data: one\n\ndata: two\n\n');
    assert.strictEqual((await fetch(base + '/portmemx')).headers.get('x-upstream'), 'jarvis');
    upstream.close();
    await new Promise(r => setTimeout(r, 50));
    assert.strictEqual((await fetch(base + '/anything')).status, 502);
  } finally { server.close(); upstream.close(); }
});
