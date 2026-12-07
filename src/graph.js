'use strict';
// Read-only questions on a pack: profile, search, get. No file access, so the same code
// runs in the MCP server (via Store) and in the browser playground.

function fold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i').replace(/ə/g, 'e').replace(/ß/g, 'ss');
}

function profileText(pack) {
  const p = pack.profile || {};
  const out = [];
  if (p.summary) out.push('About: ' + p.summary);
  if ((p.preferences || []).length) out.push('Preferences:\n- ' + p.preferences.join('\n- '));
  if ((p.rules || []).length) out.push('Rules:\n- ' + p.rules.join('\n- '));
  return out.length ? out.join('\n\n') : 'No profile yet.';
}

function search(pack, { query = '', type, limit = 8 } = {}) {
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
    list = list.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }
  return list.slice(0, limit).map(n => ({ ...n, links: degree.get(n.id) }));
}

// One node plus its neighbourhood; depth 2 follows one more step (titles only).
function get(pack, { id, depth = 1 }) {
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

module.exports = { fold, profileText, search, get };
