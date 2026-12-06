'use strict';
// Read an Octo-Arms (Jarvis) memory.json and turn it into a context pack.
// Octo-Arms format: { counter, nodes: { id: {id,type,title,summary,tags,date,created} }, links: [{from,to,relation,date}] }

const { emptyPack, looksSecret, NODE_TYPES } = require('../pack');

function fromOctoArms(graph, { name = 'Octo-Arms' } = {}) {
  if (!graph || typeof graph.nodes !== 'object' || !Array.isArray(graph.links)) {
    throw new Error('This does not look like an Octo-Arms memory file (expected "nodes" and "links").');
  }
  const pack = emptyPack({ kind: 'octo-arms', name, exported: new Date().toISOString() });
  const kept = new Set();
  let skipped = 0;

  for (const n of Object.values(graph.nodes)) {
    const texts = [n.title, n.summary, ...(n.tags || [])];
    if (texts.some(looksSecret)) { skipped++; continue; } // never carry a secret across
    const node = {
      id: String(n.id),
      type: NODE_TYPES.includes(n.type) ? n.type : 'note',
      title: String(n.title || '').slice(0, 120),
      summary: String(n.summary || '').slice(0, 1500),
    };
    const tags = (n.tags || []).map(String).filter(Boolean).slice(0, 10);
    if (tags.length) node.tags = tags;
    if (/^\d{4}-\d{2}-\d{2}$/.test(n.date || '')) node.date = n.date;
    if (!node.title || !node.summary) { skipped++; continue; }
    pack.nodes.push(node);
    kept.add(node.id);
  }

  for (const l of graph.links) {
    if (!kept.has(l.from) || !kept.has(l.to) || l.from === l.to || !l.relation) continue;
    if (looksSecret(l.relation)) continue;
    const edge = { from: l.from, to: l.to, relation: String(l.relation).slice(0, 60) };
    if (/^\d{4}-\d{2}-\d{2}$/.test(l.date || '')) edge.date = l.date;
    pack.edges.push(edge);
  }

  return { pack, skipped };
}

module.exports = { fromOctoArms };
