'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { validate, looksSecret, emptyPack } = require('../src/pack');
const { fromOctoArms } = require('../src/adapters/octo-arms');
const { fromExportAnswer, extractJson, EXPORT_PROMPT } = require('../src/adapters/export-prompt');
const { renderMarkdown } = require('../src/render/markdown');

const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', 'octo-memory.sample.json'), 'utf8'));

test('Octo-Arms memory becomes a valid pack and keeps every link', () => {
  const { pack, skipped } = fromOctoArms(sample, { name: 'Jarvis' });
  assert.strictEqual(skipped, 0);
  assert.strictEqual(pack.nodes.length, 6);
  assert.strictEqual(pack.edges.length, 4);
  assert.deepStrictEqual(validate(pack), { ok: true, errors: [] });
  assert.ok(pack.edges.some(e => e.from === 'm1' && e.to === 'm2' && e.relation === 'came from'));
});

test('a node that looks like a secret is never carried over', () => {
  const g = structuredClone(sample);
  g.nodes.m7 = { id: 'm7', type: 'note', title: 'Bot key', summary: 'token: 123456789:AAabcdefghijklmnopqrstuvwxyz0123456789', tags: [], date: '2026-11-20' };
  g.links.push({ from: 'm7', to: 'm1', relation: 'used by' });
  const { pack, skipped } = fromOctoArms(g);
  assert.strictEqual(skipped, 1);
  assert.ok(!pack.nodes.some(n => n.id === 'm7'));
  assert.ok(!pack.edges.some(e => e.from === 'm7'));
});

test('validator catches broken links, duplicates and secrets', () => {
  const p = emptyPack({ kind: 'manual' });
  p.nodes.push({ id: 'a', type: 'note', title: 'x', summary: 'password = hunter2' });
  p.nodes.push({ id: 'a', type: 'note', title: 'y', summary: 'fine' });
  p.edges.push({ from: 'a', to: 'missing', relation: 'led to' });
  const v = validate(p);
  assert.strictEqual(v.ok, false);
  const all = v.errors.join('\n');
  assert.match(all, /secret/);
  assert.match(all, /duplicate/);
  assert.match(all, /missing node/);
});

test('looksSecret does not flag ordinary long words', () => {
  assert.strictEqual(looksSecret('Internationalization and accessibility considerations'), false);
  assert.strictEqual(looksSecret('sk-abcdefghijklmnop'), true);
});

test('export-prompt answer from any chatbot becomes a pack, ids re-numbered, links kept', () => {
  const answer = 'Sure! Here is your memory:\n```json\n' + JSON.stringify({
    profile: { summary: 'A student developer.', preferences: ['Short answers'], rules: ['Never store passwords'] },
    nodes: [
      { id: 'proj-1', type: 'project', title: 'Bike map', summary: 'OSM map of repair stations.' },
      { id: 'evt', type: 'event', title: 'Flat tyre', summary: 'Flat tyre far from home.', date: '2026-10-20' },
      { id: 'x', type: 'weird', title: 'Unknown type', summary: 'Becomes a note.' },
    ],
    edges: [
      { from: 'proj-1', to: 'evt', relation: 'came from' },
      { from: 'proj-1', to: 'nope', relation: 'dangling' },
    ],
  }) + '\n```\nHope this helps!';
  const { pack } = fromExportAnswer(answer, { name: 'ChatGPT' });
  assert.deepStrictEqual(validate(pack), { ok: true, errors: [] });
  assert.deepStrictEqual(pack.nodes.map(n => n.id), ['n1', 'n2', 'n3']);
  assert.strictEqual(pack.nodes[2].type, 'note');
  assert.deepStrictEqual(pack.edges, [{ from: 'n1', to: 'n2', relation: 'came from' }]);
  assert.deepStrictEqual(pack.profile.rules, ['Never store passwords']);
});

test('extractJson explains clearly when there is no JSON', () => {
  assert.throws(() => extractJson('I do not remember anything.'), /No JSON|not valid JSON/);
});

test('the export prompt asks for links, not only facts', () => {
  assert.match(EXPORT_PROMPT, /edges/);
  assert.match(EXPORT_PROMPT, /led to/);
});

test('markdown keeps links and respects a character budget', () => {
  const { pack } = fromOctoArms(sample);
  pack.profile = { summary: 'Student developer.', preferences: ['Short answers'] };
  const full = renderMarkdown(pack);
  assert.match(full, /\[m1\] Bike repair map/);
  assert.match(full, /→ came from → \[m2\] Flat tyre far from any shop/);
  assert.match(full, /## About me/);
  const small = renderMarkdown(pack, { maxChars: 1100 });
  assert.ok(small.length < full.length);
  assert.match(small, /left out to fit/);
  assert.match(small, /\[m1\]/, 'the most connected node is kept');
});

test('the export prompt leaves out personal details by default, with a line the user can delete', () => {
  const lines = EXPORT_PROMPT.split('\n');
  const i = lines.findIndex(l => /health and medical/.test(l) && /income/.test(l) && /family/.test(l));
  assert.ok(i > 0, 'privacy rule exists on one line');
  assert.match(lines[i + 1], /^# .*Delete the line above/);
});

test('the export prompt offers a file and forbids today as a fake date', () => {
  assert.match(EXPORT_PROMPT, /portmem-export\.json/);
  assert.match(EXPORT_PROMPT, /never use today's date/);
});

test('findExportFile picks the newest portmem-export file from Downloads or Desktop', () => {
  const { findExportFile } = require('../src/adapters/export-prompt');
  const os = require('os');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-dl-'));
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-cwd-'));
  assert.strictEqual(findExportFile({ home, cwd }), null);
  fs.mkdirSync(path.join(home, 'Downloads')); fs.mkdirSync(path.join(home, 'Desktop'));
  const a = path.join(home, 'Downloads', 'portmem-export.json');
  const b = path.join(home, 'Desktop', 'portmem-export (1).json');
  fs.writeFileSync(a, '{}'); fs.writeFileSync(b, '{}');
  fs.writeFileSync(path.join(home, 'Downloads', 'other.json'), '{}');
  fs.utimesSync(a, new Date(1000), new Date(1000));
  assert.strictEqual(findExportFile({ home, cwd }), b);
});
