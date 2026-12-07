'use strict';
// A context pack on disk that can be searched, followed and written to.
// This is what makes MCP worth installing: the pack stops being a frozen copy.

const fs = require('fs');
const path = require('path');
const { validate, looksSecret, emptyPack, NODE_TYPES } = require('./pack');
const graph = require('./graph');
const { fold } = graph;

const today = () => new Date().toISOString().slice(0, 10);

class Store {
  constructor(file) {
    this.file = path.resolve(file);
    this.queue = Promise.resolve();
  }

  load() {
    if (!fs.existsSync(this.file)) return emptyPack({ kind: 'manual', name: 'PortMem' });
    const pack = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    const v = validate(pack);
    if (!v.ok) throw new Error('The pack file is invalid: ' + v.errors.slice(0, 3).join('; '));
    return pack;
  }

  // Atomic write so a crash never leaves half a file.
  save(pack) {
    const v = validate(pack);
    if (!v.ok) throw new Error('Refusing to write an invalid pack: ' + v.errors.slice(0, 3).join('; '));
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(pack, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  // Writes run one after another.
  serial(fn) {
    const p = this.queue.then(fn);
    this.queue = p.catch(() => {});
    return p;
  }

  profile() { return graph.profileText(this.load()); }

  search(opts = {}) { return graph.search(this.load(), opts); }

  get(opts) { return graph.get(this.load(), opts); }

  async remember({ type, title, summary, tags = [], date, links = [] }) {
    if (!NODE_TYPES.includes(type)) throw new Error('type must be one of: ' + NODE_TYPES.join(', '));
    title = String(title || '').trim();
    summary = String(summary || '').trim();
    if (!title || !summary) throw new Error('title and summary are required');
    if ([title, summary, ...tags].some(looksSecret)) {
      throw new Error('This looks like a password, token or API key. Secrets are never stored.');
    }
    return this.serial(() => {
      const pack = this.load();
      const dup = pack.nodes.find(n => n.type === type && fold(n.title) === fold(title));
      if (dup) return { saved: false, reason: 'An item with this title already exists', id: dup.id };
      let max = 0;
      for (const n of pack.nodes) { const m = /^p(\d+)$/.exec(n.id); if (m) max = Math.max(max, Number(m[1])); }
      const id = 'p' + (max + 1);
      const node = { id, type, title: title.slice(0, 120), summary: summary.slice(0, 1500), date: /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : today() };
      const t = (Array.isArray(tags) ? tags : []).map(String).filter(Boolean).slice(0, 10);
      if (t.length) node.tags = t;
      pack.nodes.push(node);
      const linked = [], missing = [];
      for (const l of Array.isArray(links) ? links : []) {
        if (!l || !l.relation || looksSecret(l.relation) || !pack.nodes.some(n => n.id === l.target) || l.target === id) { missing.push(l && l.target); continue; }
        pack.edges.push({ from: id, to: l.target, relation: String(l.relation).slice(0, 60), date: today() });
        linked.push(l.target);
      }
      this.save(pack);
      return { saved: true, id, linked, notLinked: missing.filter(Boolean) };
    });
  }

  async link({ from, to, relation }) {
    relation = String(relation || '').trim().slice(0, 60);
    if (!relation) throw new Error('relation is required, for example "part of", "led to"');
    if (looksSecret(relation)) throw new Error('relation looks like a secret');
    return this.serial(() => {
      const pack = this.load();
      if (!pack.nodes.some(n => n.id === from) || !pack.nodes.some(n => n.id === to)) throw new Error('both items must exist');
      if (from === to) throw new Error('an item cannot link to itself');
      if (pack.edges.some(e => e.from === from && e.to === to && e.relation === relation)) return { linked: false, reason: 'already linked' };
      pack.edges.push({ from, to, relation, date: today() });
      this.save(pack);
      return { linked: true };
    });
  }
}

module.exports = { Store };
