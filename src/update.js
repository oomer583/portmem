'use strict';
// `portmem update`: get the newest code from GitHub.
// - In a git checkout (e.g. C:\portmem): git pull --ff-only.
// - In the installed copy (~/.portmem/app): clone next to it, check that the new copy runs,
//   and only then swap it in. If anything fails, the old copy stays untouched.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO_URL = 'https://github.com/oomer583/portmem';
const ROOT = path.join(__dirname, '..');

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function version(root = ROOT) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  let commit = null;
  try { commit = git(['rev-parse', '--short', 'HEAD'], root); } catch {
    const f = path.join(root, '.commit');
    if (fs.existsSync(f)) commit = fs.readFileSync(f, 'utf8').trim();
  }
  return { version: pkg, commit };
}

// Which copy to update: this one if it is a git checkout or the installed copy;
// otherwise (e.g. run through npx from a temporary folder) the installed copy in ~/.portmem/app.
function resolveRoot(here = ROOT, home = os.homedir()) {
  const installed = path.join(home, '.portmem', 'app');
  if (fs.existsSync(path.join(here, '.git'))) return here;
  if (path.resolve(here) === path.resolve(installed)) return here;
  if (fs.existsSync(installed)) return installed;
  throw new Error('PortMem is not installed yet. Run: npx -y github:oomer583/portmem install');
}

function hasGit() {
  try { git(['--version']); return true; } catch { return false; }
}

function update({ root = resolveRoot(), url = REPO_URL, node = process.execPath } = {}) {
  if (!hasGit()) throw new Error('git is needed for updates. Install it from https://git-scm.com, or run: npx -y github:oomer583/portmem install');
  const before = version(root).commit;

  if (fs.existsSync(path.join(root, '.git'))) {
    if (git(['status', '--porcelain', '--untracked-files=no'], root)) {
      throw new Error('This copy has local changes. Commit or undo them first, then run update again.');
    }
    git(['pull', '--ff-only'], root);
    const after = version(root).commit;
    return { mode: 'git', before, after, changed: before !== after };
  }

  const next = root + '.new';
  const old = root + '.old';
  fs.rmSync(next, { recursive: true, force: true });
  try {
    git(['clone', '--depth', '1', '--quiet', url, next]);
    const after = git(['rev-parse', '--short', 'HEAD'], next);
    if (after === before) { fs.rmSync(next, { recursive: true, force: true }); return { mode: 'copy', before, after, changed: false }; }
    execFileSync(node, [path.join(next, 'bin', 'portmem.js'), '--version'], { stdio: 'ignore' }); // the new copy must at least start
    fs.writeFileSync(path.join(next, '.commit'), after);
    fs.rmSync(path.join(next, '.git'), { recursive: true, force: true });
    fs.rmSync(old, { recursive: true, force: true });
    fs.renameSync(root, old);
    try { fs.renameSync(next, root); } catch (e) { fs.renameSync(old, root); throw e; }
    fs.rmSync(old, { recursive: true, force: true });
    return { mode: 'copy', before, after, changed: true };
  } catch (e) {
    fs.rmSync(next, { recursive: true, force: true });
    throw new Error('Update failed, your current version is unchanged: ' + e.message.split('\n')[0]);
  }
}

module.exports = { update, version, resolveRoot, REPO_URL };
