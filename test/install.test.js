'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { install, uninstall } = require('../src/install');

function fakeHome(platform) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-home-'));
  const env = { APPDATA: path.join(home, 'AppData', 'Roaming') };
  const userDir = platform === 'win32' ? env.APPDATA : path.join(home, '.config');
  fs.mkdirSync(path.join(userDir, 'Claude'), { recursive: true });
  fs.writeFileSync(path.join(userDir, 'Claude', 'claude_desktop_config.json'), JSON.stringify({ mcpServers: { jarvis: { command: 'node', args: ['j.js'] } }, other: 1 }));
  fs.mkdirSync(path.join(home, '.cursor'));                       // folder but no config file yet
  fs.mkdirSync(path.join(userDir, 'Code', 'User'), { recursive: true });
  fs.writeFileSync(path.join(userDir, 'Code', 'User', 'mcp.json'), '{ // comment\n "servers": {} }'); // JSONC: must be skipped, not broken
  fs.mkdirSync(path.join(home, '.codex'));
  fs.writeFileSync(path.join(home, '.codex', 'config.toml'), 'model = "x"\n\n[mcp_servers.other]\ncommand = "a"\n');
  return { home, env, userDir };
}

test('install adds PortMem to every detected client in its own format and keeps other servers', () => {
  const { home, env, userDir } = fakeHome('linux');
  const calls = [];
  const r = install({ home, env, platform: 'linux', node: '/usr/bin/node', run: (...a) => calls.push(a) });
  const status = Object.fromEntries(r.report.map(x => [x.client, x.status]));
  assert.strictEqual(status['Claude Desktop'], 'added');
  assert.strictEqual(status['Cursor'], 'added');
  assert.strictEqual(status['Codex'], 'added');
  assert.strictEqual(status['VS Code'], 'skipped');
  assert.strictEqual(status['Windsurf'], 'not found');

  const claude = JSON.parse(fs.readFileSync(path.join(userDir, 'Claude', 'claude_desktop_config.json'), 'utf8'));
  assert.deepStrictEqual(claude.mcpServers.jarvis, { command: 'node', args: ['j.js'] });
  assert.strictEqual(claude.other, 1);
  assert.deepStrictEqual(claude.mcpServers.portmem.args.slice(1), ['serve', path.join(home, '.portmem', 'pack.json')]);
  assert.ok(fs.existsSync(claude.mcpServers.portmem.args[0]), 'config points at the stable app copy');
  assert.ok(fs.existsSync(path.join(userDir, 'Claude', 'claude_desktop_config.json.before-portmem')));
  assert.ok(fs.readFileSync(path.join(userDir, 'Code', 'User', 'mcp.json'), 'utf8').includes('// comment'), 'JSONC file left untouched');

  const toml = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8');
  assert.match(toml, /\[mcp_servers\.other\]/);
  assert.match(toml, /\[mcp_servers\.portmem\]\ncommand = "\/usr\/bin\/node"\nargs = \[/);

  install({ home, env, platform: 'linux', node: '/usr/bin/node', run: () => {} }); // running twice must not duplicate
  assert.strictEqual(fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8').match(/mcp_servers\.portmem/g).length, 1);

  const u = uninstall({ home, env, platform: 'linux', run: () => {} });
  assert.ok(u.report.some(x => x.client === 'Claude Desktop' && x.status === 'removed'));
  const after = JSON.parse(fs.readFileSync(path.join(userDir, 'Claude', 'claude_desktop_config.json'), 'utf8'));
  assert.strictEqual(after.mcpServers.portmem, undefined);
  assert.ok(after.mcpServers.jarvis);
  const tomlAfter = fs.readFileSync(path.join(home, '.codex', 'config.toml'), 'utf8');
  assert.doesNotMatch(tomlAfter, /portmem/);
  assert.match(tomlAfter, /\[mcp_servers\.other\]/);
});

test('install uses the VS Code format and Windows paths', () => {
  const { home, env, userDir } = fakeHome('win32');
  fs.writeFileSync(path.join(userDir, 'Code', 'User', 'mcp.json'), '{"servers":{}}');
  install({ home, env, platform: 'win32', node: 'C:\\node\\node.exe', run: () => {}, only: ['vscode', 'claude-desktop'] });
  const vs = JSON.parse(fs.readFileSync(path.join(userDir, 'Code', 'User', 'mcp.json'), 'utf8'));
  assert.strictEqual(vs.servers.portmem.type, 'stdio');
  assert.strictEqual(vs.servers.portmem.command, 'C:\\node\\node.exe');
  assert.ok(!fs.existsSync(path.join(home, '.cursor', 'mcp.json')), '--only limits the clients');
});

test('install --memory uses the given memory file', () => {
  const { home, env, userDir } = fakeHome('linux');
  const mem = path.join(home, 'Documents', 'my.json');
  install({ home, env, platform: 'linux', run: () => {}, memory: mem, only: ['claude-desktop'] });
  const c = JSON.parse(fs.readFileSync(path.join(userDir, 'Claude', 'claude_desktop_config.json'), 'utf8'));
  assert.strictEqual(c.mcpServers.portmem.args[2], mem);
});
