'use strict';
// `portmem install`: add PortMem to every MCP client found on this computer, each in its own format.
// Copies the app to ~/.portmem/app so the config never points at a temporary npx folder,
// backs up every config file before changing it, and can undo everything with `portmem uninstall`.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const NAME = 'portmem';

function clients(home, platform, env) {
  const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const macSupport = path.join(home, 'Library', 'Application Support');
  const xdg = env.XDG_CONFIG_HOME || path.join(home, '.config');
  const userDir = platform === 'win32' ? appData : platform === 'darwin' ? macSupport : xdg;
  return [
    { id: 'claude-desktop', name: 'Claude Desktop', dir: path.join(userDir, 'Claude'), file: 'claude_desktop_config.json', key: 'mcpServers' },
    { id: 'cursor', name: 'Cursor', dir: path.join(home, '.cursor'), file: 'mcp.json', key: 'mcpServers' },
    { id: 'windsurf', name: 'Windsurf', dir: path.join(home, '.codeium', 'windsurf'), file: 'mcp_config.json', key: 'mcpServers' },
    { id: 'vscode', name: 'VS Code', dir: path.join(userDir, 'Code', 'User'), file: 'mcp.json', key: 'servers', vscode: true },
    { id: 'gemini-cli', name: 'Gemini CLI', dir: path.join(home, '.gemini'), file: 'settings.json', key: 'mcpServers' },
    { id: 'claude-code', name: 'Claude Code', dir: path.join(home, '.claude'), file: null, cli: 'claude' },
    { id: 'codex', name: 'Codex', dir: path.join(home, '.codex'), file: 'config.toml', toml: true },
  ];
}

function copyApp(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  for (const part of ['bin', 'src', 'package.json', 'LICENSE']) {
    fs.cpSync(path.join(from, part), path.join(to, part), { recursive: true });
  }
  // Remember which version this is, so `portmem update` and `--version` work in the copy.
  let commit = null;
  try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: from, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch {
    if (fs.existsSync(path.join(from, '.commit'))) commit = fs.readFileSync(path.join(from, '.commit'), 'utf8').trim();
  }
  if (commit) fs.writeFileSync(path.join(to, '.commit'), commit);
}

function backup(file) {
  if (fs.existsSync(file) && !fs.existsSync(file + '.before-portmem')) fs.copyFileSync(file, file + '.before-portmem');
}

function readJson(file) {
  if (!fs.existsSync(file)) return {};
  const text = fs.readFileSync(file, 'utf8');
  if (!text.trim()) return {};
  return JSON.parse(text); // throws on comments; we then skip that client instead of breaking its file
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(file + '.tmp', file);
}

const tomlStr = (s) => JSON.stringify(s); // JSON string escaping is valid TOML basic-string escaping

function tomlBlock(command, args) {
  return `[mcp_servers.${NAME}]\ncommand = ${tomlStr(command)}\nargs = [${args.map(tomlStr).join(', ')}]\n`;
}

function removeTomlBlock(text) {
  // Drop the [mcp_servers.portmem] table line by line, up to the next table header.
  const out = [];
  let skipping = false;
  for (const line of text.split('\n')) {
    if (/^\s*\[/.test(line) && !/^\s*\[\s*"/.test(line)) skipping = line.trim() === `[mcp_servers.${NAME}]`;
    if (!skipping) out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

function hasCli(cmd, platform) {
  try { execFileSync(platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' }); return true; } catch { return false; }
}

function install({ home = os.homedir(), platform = process.platform, env = process.env, repo = path.join(__dirname, '..'), memory, only, node = process.execPath, run = execFileSync } = {}) {
  const root = path.join(home, '.portmem');
  const app = path.join(root, 'app');
  const pack = path.resolve(memory || path.join(root, 'pack.json'));
  if (path.resolve(repo) !== path.resolve(app)) copyApp(repo, app);
  const script = path.join(app, 'bin', 'portmem.js');
  const args = [script, 'serve', pack];
  const report = [];

  for (const c of clients(home, platform, env)) {
    if (only && !only.includes(c.id)) continue;
    if (!fs.existsSync(c.dir)) { report.push({ client: c.name, status: 'not found' }); continue; }
    try {
      if (c.cli) {
        if (!hasCli(c.cli, platform)) { report.push({ client: c.name, status: 'not found' }); continue; }
        try { run(c.cli, ['mcp', 'remove', '-s', 'user', NAME], { stdio: 'ignore' }); } catch { /* not there yet */ }
        run(c.cli, ['mcp', 'add', '-s', 'user', NAME, '--', node, ...args], { stdio: 'ignore' });
      } else if (c.toml) {
        const file = path.join(c.dir, c.file);
        const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
        backup(file);
        fs.writeFileSync(file, removeTomlBlock(old).replace(/\s*$/, '\n\n') + tomlBlock(node, args));
      } else {
        const file = path.join(c.dir, c.file);
        const data = readJson(file);
        backup(file);
        data[c.key] = data[c.key] || {};
        data[c.key][NAME] = c.vscode ? { type: 'stdio', command: node, args } : { command: node, args };
        writeJson(file, data);
      }
      report.push({ client: c.name, status: 'added' });
    } catch (e) {
      report.push({ client: c.name, status: 'skipped', reason: e.message.split('\n')[0] });
    }
  }
  return { pack, app, report };
}

function uninstall({ home = os.homedir(), platform = process.platform, env = process.env, run = execFileSync } = {}) {
  const report = [];
  for (const c of clients(home, platform, env)) {
    try {
      if (c.cli) {
        if (!fs.existsSync(c.dir) || !hasCli(c.cli, platform)) continue;
        run(c.cli, ['mcp', 'remove', '-s', 'user', NAME], { stdio: 'ignore' });
        report.push({ client: c.name, status: 'removed' });
        continue;
      }
      const file = path.join(c.dir, c.file);
      if (!fs.existsSync(file)) continue;
      if (c.toml) {
        const old = fs.readFileSync(file, 'utf8');
        if (!old.includes(`[mcp_servers.${NAME}]`)) continue;
        fs.writeFileSync(file, removeTomlBlock(old));
      } else {
        const data = readJson(file);
        if (!data[c.key] || !data[c.key][NAME]) continue;
        delete data[c.key][NAME];
        writeJson(file, data);
      }
      report.push({ client: c.name, status: 'removed' });
    } catch (e) {
      report.push({ client: c.name, status: 'skipped', reason: e.message.split('\n')[0] });
    }
  }
  fs.rmSync(path.join(home, '.portmem', 'app'), { recursive: true, force: true });
  return { report, kept: path.join(home, '.portmem') };
}

module.exports = { install, uninstall, clients };
