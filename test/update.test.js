'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { update, version } = require('../src/update');

const REPO = path.join(__dirname, '..');
const g = (args, cwd) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// A local "GitHub": a bare repo with the current code, plus a way to push a new commit to it.
function fakeGithub() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-gh-'));
  const bare = path.join(dir, 'remote.git');
  const work = path.join(dir, 'work');
  g(['init', '--bare', '-q', '-b', 'main', bare], dir);
  fs.mkdirSync(work);
  for (const p of ['bin', 'src', 'package.json', 'LICENSE']) fs.cpSync(path.join(REPO, p), path.join(work, p), { recursive: true });
  g(['init', '-q', '-b', 'main'], work); g(['add', '-A'], work); g(['commit', '-q', '-m', 'v1'], work);
  g(['remote', 'add', 'origin', bare], work); g(['push', '-q', 'origin', 'main'], work);
  const publish = () => { fs.appendFileSync(path.join(work, 'LICENSE'), '\n'); g(['commit', '-qam', 'v2'], work); g(['push', '-q', 'origin', 'main'], work); return g(['rev-parse', '--short', 'HEAD'], work); };
  return { dir, bare, publish };
}

test('update in a git checkout pulls the new commit', () => {
  const gh = fakeGithub();
  const clone = path.join(gh.dir, 'clone');
  g(['clone', '-q', gh.bare, clone]);
  assert.strictEqual(update({ root: clone }).changed, false);
  const v2 = gh.publish();
  const r = update({ root: clone });
  assert.strictEqual(r.mode, 'git');
  assert.strictEqual(r.after, v2);
  assert.strictEqual(version(clone).commit, v2);
});

test('update in a git checkout refuses to run over local changes', () => {
  const gh = fakeGithub();
  const clone = path.join(gh.dir, 'clone');
  g(['clone', '-q', gh.bare, clone]);
  fs.appendFileSync(path.join(clone, 'LICENSE'), 'edit');
  assert.throws(() => update({ root: clone }), /local changes/);
});

test('update in an installed copy swaps in the new code and keeps nothing behind', () => {
  const gh = fakeGithub();
  const app = path.join(gh.dir, 'home', '.portmem', 'app');
  fs.mkdirSync(path.dirname(app), { recursive: true });
  g(['clone', '-q', '--depth', '1', 'file://' + gh.bare, app]);
  const v1 = g(['rev-parse', '--short', 'HEAD'], app);
  fs.rmSync(path.join(app, '.git'), { recursive: true, force: true });
  fs.writeFileSync(path.join(app, '.commit'), v1);
  assert.strictEqual(update({ root: app, url: 'file://' + gh.bare }).changed, false);
  const v2 = gh.publish();
  const r = update({ root: app, url: 'file://' + gh.bare });
  assert.deepStrictEqual([r.mode, r.before, r.after, r.changed], ['copy', v1, v2, true]);
  assert.strictEqual(version(app).commit, v2);
  assert.ok(!fs.existsSync(app + '.new') && !fs.existsSync(app + '.old'));
  assert.ok(!fs.existsSync(path.join(app, '.git')));
});

test('a failed update leaves the installed copy untouched', () => {
  const gh = fakeGithub();
  const app = path.join(gh.dir, 'app');
  fs.cpSync(path.join(REPO, 'bin'), path.join(app, 'bin'), { recursive: true });
  fs.cpSync(path.join(REPO, 'src'), path.join(app, 'src'), { recursive: true });
  fs.cpSync(path.join(REPO, 'package.json'), path.join(app, 'package.json'));
  fs.writeFileSync(path.join(app, '.commit'), 'old1234');
  assert.throws(() => update({ root: app, url: 'file:///nonexistent/repo.git' }), /unchanged/);
  assert.strictEqual(fs.readFileSync(path.join(app, '.commit'), 'utf8'), 'old1234');
  assert.ok(!fs.existsSync(app + '.new'));
});

test('update run from a temporary npx folder targets the installed copy', () => {
  const { resolveRoot } = require('../src/update');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'portmem-rr-'));
  const npxCopy = path.join(home, 'npx-cache', 'portmem');
  fs.mkdirSync(npxCopy, { recursive: true });
  assert.throws(() => resolveRoot(npxCopy, home), /not installed/);
  const app = path.join(home, '.portmem', 'app');
  fs.mkdirSync(app, { recursive: true });
  assert.strictEqual(resolveRoot(npxCopy, home), app);
  assert.strictEqual(resolveRoot(app, home), app);
  fs.mkdirSync(path.join(npxCopy, '.git'));
  assert.strictEqual(resolveRoot(npxCopy, home), npxCopy, 'a git checkout updates itself');
});
