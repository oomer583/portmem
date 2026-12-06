'use strict';
// A context pack on disk that can be searched, followed and written to.
// This is what makes MCP worth installing: the pack stops being a frozen copy.

const fs = require('fs');
const path = require('path');
const { validate, looksSecret, emptyPack, NODE_TYPES } = require('./pack');

function fold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i').replace(/ə/g, 'e').replace(/ß/g, 'ss');
}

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

  profile() {
    const p = this.load().profile || {};
    const out = [];
    if (p.summary) out.push('About: ' + p.summary);
    if ((p.preferences || []).length) out.push('Preferences:\n- ' + p.preferences.join('\n- '));
    if ((p.rules || []).length) out.push('Rules:\n- ' + p.rules.join('\n- '));
    return out.length ? out.join('\n\n') : 'No profile yet.';
  }

  search({ query = '', type, limit = 8 } = {}) {
    const pack = this.load();
    limit = Math.min(Math.max(Number(limit) || 8, 1), 25);
    const degree = new Map(pack.nodes.map(n => [n.id, 0]));
    for (const e of pack.edges) { degree.set(e.from, degree.get(e.from) + 1); degree.set(e.to, degree.get(e.to) + 1); }
    let list = pack.nodes.filter(n => !type || n.type === type);
    const words = fold(query).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1);
    if (words.length) {
      list = list.map(n => {
        const t = fold(n.title), g = fold((n.tags || []).join(' ')), s = fold(n.summary);
        let score = 0;
        for (const w of words) score += (t.includes(w) ? 3 : 0) + (g.includes(w) ? 2 : 0) + (s.includes(w) ? 1 : 0);
        return { n, score };
      }).filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score || degree.get(b.n.id) - degree.get(a.n.id))
        .map(x => x.n);
    } else {
      list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }
    return list.slice(0, limit).map(n => ({ ...n, links: degree.get(n.id) }));
  }

  // One node plus its neighbourhood; depth 2 follows one more step (titles only).
  get({ id, depth = 1 }) {
    const pack = this.load();
    const byId = new Map(pack.nodes.map(n => [n.id, n]));
    const node = byId.get(id);
    if (!node) throw new Error('No item with id "' + id + '". Search first to find the right id.');
    const around = (nid) => pack.edges.filter(e => e.from === nid || e.to === nid).map(e => {
      const out = e.from === nid;
      const other = byId.get(out ? e.to : e.from);
      return other && { direction: out ? 'out' : 'in', relation: e.relation, id: other.id, type: other.type, title: other.title, summary: other.summary };
    }).filter(Boolean);
    const links = around(id);
    if (Number(depth) === 2) {
      for (const l of links) {
        l.next = around(l.id).filter(x => x.id !== id).map(({ direction, relation, id: xid, title }) => ({ direction, relation, id: xid, title }));
      }
    }
    return { ...node, links };
  }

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
