'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

test('docs/portmem.js is built from the current src (run scripts/build-playground.js)', () => {
  const root = path.join(__dirname, '..');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-'));
  for (const d of ['src', 'scripts', 'examples']) fs.cpSync(path.join(root, d), path.join(tmp, d), { recursive: true });
  execFileSync(process.execPath, [path.join(tmp, 'scripts', 'build-playground.js')]);
  assert.strictEqual(fs.readFileSync(path.join(tmp, 'docs', 'portmem.js'), 'utf8'), fs.readFileSync(path.join(root, 'docs', 'portmem.js'), 'utf8'));
});

test('the browser bundle answers the same as the server code', () => {
  global.window = {};
  require('../docs/portmem.js');
  const pack = require('../docs/demo-pack.json');
  const graph = require('../src/graph');
  assert.deepStrictEqual(window.PortMem.graph.get(pack, { id: 'd4', depth: 2 }), graph.get(pack, { id: 'd4', depth: 2 }));
  delete global.window;
});
