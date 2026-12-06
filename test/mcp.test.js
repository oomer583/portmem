'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Store } = require('../src/store');
const { makeTools, handle } = require('../src/mcp/tools');
const { fromOctoArms } = require('../src/adapters/octo-arms');

const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'octo-memory.sample.json'), 'utf8'));

function tmpPack() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-'));
  const file = path.join(dir, 'pack.json');
  fs.writeFileSync(file, JSON.stringify(fromOctoArms(sample).pack, null, 2));
  return file;
}

test('store: search finds by title and empty query returns newest', () => {
  const s = new Store(tmpPack());
  const all = s.search({});
  assert.ok(all.length > 0);
  const first = all[0];
  const hit = s.search({ query: first.title.split(' ')[0] });
  assert.ok(hit.some(n => n.id === first.id));
  assert.strictEqual(s.search({ query: 'zzqqxx' }).length, 0);
});

test('store: get follows links, depth 2 adds next step', () => {
  const s = new Store(tmpPack());
  const pack = s.load();
  const hub = pack.nodes.map(n => ({ n, d: pack.edges.filter(e => e.from === n.id || e.to === n.id).length }))
    .sort((a, b) => b.d - a.d)[0].n;
  const one = s.get({ id: hub.id });
  assert.ok(one.links.length > 0);
  assert.ok(one.links.every(l => l.next === undefined));
  const two = s.get({ id: hub.id, depth: 2 });
  assert.ok(two.links.every(l => Array.isArray(l.next)));
  assert.throws(() => s.get({ id: 'nope' }), /No item/);
});

test('store: remember writes, links, refuses duplicates and secrets', async () => {
  const file = tmpPack();
  const s = new Store(file);
  const target = s.load().nodes[0].id;
  const r = await s.remember({ type: 'decision', title: 'Use MCP first', summary: 'MCP does what a prompt cannot.', links: [{ target, relation: 'part of' }, { target: 'ghost', relation: 'x' }] });
  assert.strictEqual(r.saved, true);
  assert.deepStrictEqual(r.linked, [target]);
  assert.deepStrictEqual(r.notLinked, ['ghost']);
  const again = await s.remember({ type: 'decision', title: 'use mcp FIRST', summary: 'dup' });
  assert.strictEqual(again.saved, false);
  await assert.rejects(s.remember({ type: 'note', title: 'key', summary: 'sk-abc123def456ghi789jkl012mno345pqr678' }), /Secrets/);
  const reread = new Store(file).get({ id: r.id });
  assert.strictEqual(reread.links[0].id, target);
});

test('store: parallel writes do not lose data', async () => {
  const s = new Store(tmpPack());
  const before = s.load().nodes.length;
  await Promise.all(Array.from({ length: 10 }, (_, i) => s.remember({ type: 'note', title: 'note ' + i, summary: 'parallel ' + i })));
  const pack = s.load();
  assert.strictEqual(pack.nodes.length, before + 10);
  assert.strictEqual(new Set(pack.nodes.map(n => n.id)).size, pack.nodes.length);
});

test('store: link adds a relation once', async () => {
  const s = new Store(tmpPack());
  const [a, b] = s.load().nodes;
  assert.deepStrictEqual(await s.link({ from: a.id, to: b.id, relation: 'inspired' }), { linked: true });
  assert.strictEqual((await s.link({ from: a.id, to: b.id, relation: 'inspired' })).linked, false);
  await assert.rejects(s.link({ from: a.id, to: 'ghost', relation: 'x' }), /must exist/);
});

test('store: missing file starts empty and is created on first write', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-')), 'new', 'pack.json');
  const s = new Store(file);
  assert.strictEqual(s.search({}).length, 0);
  await s.remember({ type: 'fact', title: 'First memory', summary: 'Created from scratch.' });
  assert.ok(fs.existsSync(file));
});

test('mcp: initialize, tools/list, tools/call, errors, notifications', async () => {
  const tools = makeTools(new Store(tmpPack()));
  const init = await handle(tools, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
  assert.strictEqual(init.result.protocolVersion, '2025-03-26');
  assert.strictEqual(init.result.serverInfo.name, 'portmem');
  assert.strictEqual(await handle(tools, { jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await handle(tools, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepStrictEqual(list.result.tools.map(t => t.name), ['portmem_profile', 'portmem_search', 'portmem_get', 'portmem_remember', 'portmem_link']);
  assert.ok(list.result.tools.every(t => !('handler' in t)));
  const search = await handle(tools, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'portmem_search', arguments: {} } });
  assert.match(search.result.content[0].text, /links/);
  const bad = await handle(tools, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'portmem_get', arguments: { id: 'nope' } } });
  assert.strictEqual(bad.result.isError, true);
  const unknown = await handle(tools, { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope' } });
  assert.strictEqual(unknown.error.code, -32602);
  const missing = await handle(tools, { jsonrpc: '2.0', id: 6, method: 'resources/list' });
  assert.strictEqual(missing.error.code, -32601);
});

test('mcp: real stdio process answers a client session', async () => {
  const file = tmpPack();
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'bin', 'portmem.js'), 'serve', file], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  let buf = '';
  const got = new Promise((resolve) => child.stdout.on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
    if (lines.length >= 3) resolve();
  }));
  const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'portmem_remember', arguments: { type: 'idea', title: 'From stdio', summary: 'Written by a real client.' } } });
  await Promise.race([got, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))]);
  child.kill();
  assert.deepStrictEqual(lines.map(l => l.id).sort(), [1, 2, 3]);
  assert.match(lines.find(l => l.id === 3).result.content[0].text, /"saved": true/);
  assert.ok(new Store(file).search({ query: 'stdio' }).length === 1);
});
