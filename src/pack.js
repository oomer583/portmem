'use strict';
// Context pack v0.1: constants, secret check and validation. No dependencies.

const VERSION = '0.1';
const NODE_TYPES = ['event', 'project', 'decision', 'idea', 'person', 'note', 'preference', 'fact'];
const SOURCE_KINDS = ['octo-arms', 'export-prompt', 'chatgpt-export', 'claude-export', 'manual'];
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Same idea as Octo-Arms: refuse anything that looks like a credential.
const SECRET_RE = /(sk-[A-Za-z0-9_-]{10,}|\b\d{8,10}:[A-Za-z0-9_-]{30,}\b|\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(password|passwd|secret|token|api[ _-]?key)\s*[:=]\s*\S+)/i;

function looksSecret(s) {
  return SECRET_RE.test(String(s == null ? '' : s));
}

function emptyPack(source) {
  return { portmem: VERSION, created: new Date().toISOString(), source, profile: {}, nodes: [], edges: [] };
}

// Returns { ok, errors[] }. Never throws on bad input.
function validate(pack) {
  const errors = [];
  const err = (m) => errors.push(m);
  if (!pack || typeof pack !== 'object' || Array.isArray(pack)) return { ok: false, errors: ['pack must be a JSON object'] };

  if (pack.portmem !== VERSION) err('portmem must be "' + VERSION + '"');
  if (typeof pack.created !== 'string' || isNaN(Date.parse(pack.created))) err('created must be an ISO timestamp');
  if (!pack.source || !SOURCE_KINDS.includes(pack.source.kind)) err('source.kind must be one of: ' + SOURCE_KINDS.join(', '));

  const str = (v, max, where) => {
    if (typeof v !== 'string' || !v.trim()) { err(where + ' must be a non-empty string'); return; }
    if (v.length > max) err(where + ' is longer than ' + max + ' characters');
    if (looksSecret(v)) err(where + ' looks like it contains a secret');
  };
  const strList = (v, maxItems, maxLen, where) => {
    if (v === undefined) return;
    if (!Array.isArray(v)) { err(where + ' must be an array'); return; }
    if (v.length > maxItems) err(where + ' has more than ' + maxItems + ' items');
    v.forEach((x, i) => str(x, maxLen, where + '[' + i + ']'));
  };

  if (pack.profile !== undefined) {
    if (typeof pack.profile !== 'object' || pack.profile === null) err('profile must be an object');
    else {
      if (pack.profile.summary !== undefined) str(pack.profile.summary, 1500, 'profile.summary');
      strList(pack.profile.preferences, 50, 300, 'profile.preferences');
      strList(pack.profile.rules, 50, 300, 'profile.rules');
    }
  }

  const ids = new Set();
  if (!Array.isArray(pack.nodes)) err('nodes must be an array');
  else pack.nodes.forEach((n, i) => {
    const w = 'nodes[' + i + ']';
    if (!n || typeof n !== 'object') { err(w + ' must be an object'); return; }
    if (typeof n.id !== 'string' || !ID_RE.test(n.id)) err(w + '.id is invalid');
    else if (ids.has(n.id)) err(w + '.id "' + n.id + '" is a duplicate');
    else ids.add(n.id);
    if (!NODE_TYPES.includes(n.type)) err(w + '.type must be one of: ' + NODE_TYPES.join(', '));
    str(n.title, 120, w + '.title');
    str(n.summary, 1500, w + '.summary');
    strList(n.tags, 10, 60, w + '.tags');
    if (n.date !== undefined && !DATE_RE.test(n.date)) err(w + '.date must be YYYY-MM-DD');
  });

  if (!Array.isArray(pack.edges)) err('edges must be an array');
  else pack.edges.forEach((e, i) => {
    const w = 'edges[' + i + ']';
    if (!e || typeof e !== 'object') { err(w + ' must be an object'); return; }
    if (!ids.has(e.from)) err(w + '.from points at a missing node');
    if (!ids.has(e.to)) err(w + '.to points at a missing node');
    if (e.from === e.to) err(w + ' links a node to itself');
    str(e.relation, 60, w + '.relation');
    if (e.date !== undefined && !DATE_RE.test(e.date)) err(w + '.date must be YYYY-MM-DD');
  });

  return { ok: errors.length === 0, errors };
}

module.exports = { VERSION, NODE_TYPES, SOURCE_KINDS, looksSecret, emptyPack, validate };
