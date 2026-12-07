'use strict';
// Get memory out of ANY chatbot, with no API and no MCP: the user pastes this prompt
// into the old assistant, copies the answer back, and we turn it into a context pack.
// Unlike plain "summarize what you know about me" prompts, this one asks for the LINKS too.

const { emptyPack, looksSecret, NODE_TYPES } = require('../pack');

const EXPORT_PROMPT = `I am moving to another AI assistant and want to take what you know about me with me.

Write everything you remember about me from our conversations and your memory as JSON. If you can create files, give it as a downloadable file named portmem-export.json; otherwise as ONE JSON code block and nothing else. Use exactly this shape:

\`\`\`json
{
  "profile": {
    "summary": "who I am in 2-4 sentences",
    "preferences": ["how I like answers, one item each"],
    "rules": ["things I asked you to always or never do"]
  },
  "nodes": [
    {"id": "n1", "type": "project", "title": "short title", "summary": "what it is, why, current state", "date": "YYYY-MM-DD"}
  ],
  "edges": [
    {"from": "n2", "to": "n1", "relation": "part of"}
  ]
}
\`\`\`

Rules:
- "type" is one of: ${NODE_TYPES.join(', ')}.
- Add an edge whenever two items are connected: a decision that came from an event ("led to"), a task that belongs to a project ("part of"), a tool a project uses ("uses"), something that replaced something else ("replaced by"). The links matter as much as the items.
- "date" is when the thing happened. Leave it out if you do not know it; never use today's date as a placeholder. Do not invent facts.
- Never include passwords, API keys, tokens, addresses, phone numbers or e-mail addresses.
- Leave out personal details: health and medical information, body measurements, income and money, family matters and daily routines.
# Want those personal details in your memory too? Delete the line above before pasting.`;

function extractJson(text) {
  const s = String(text || '');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  if (!body.trim()) throw new Error('No JSON found in the answer. Ask the assistant to answer with the JSON block only.');
  try { return JSON.parse(body); } catch (e) {
    throw new Error('The answer is not valid JSON (' + e.message + '). Paste the full code block.');
  }
}

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// Be forgiving with what chatbots produce, strict with what we output.
function fromExportAnswer(text, { name = 'Chatbot' } = {}) {
  const raw = extractJson(text);
  const pack = emptyPack({ kind: 'export-prompt', name, exported: new Date().toISOString() });
  let skipped = 0;

  const p = raw.profile || {};
  const list = (a) => (Array.isArray(a) ? a : []).map(x => clip(x, 300)).filter(x => x && !looksSecret(x)).slice(0, 50);
  pack.profile = {};
  if (p.summary && !looksSecret(p.summary)) pack.profile.summary = clip(p.summary, 1500);
  const prefs = list(p.preferences), rules = list(p.rules);
  if (prefs.length) pack.profile.preferences = prefs;
  if (rules.length) pack.profile.rules = rules;

  const idMap = new Map();
  let counter = 0;
  for (const n of Array.isArray(raw.nodes) ? raw.nodes : []) {
    const title = clip(n && n.title, 120), summary = clip(n && n.summary, 1500);
    if (!title || !summary || looksSecret(title) || looksSecret(summary)) { skipped++; continue; }
    const id = 'n' + (++counter); // re-number: chatbot ids can collide or be malformed
    if (n.id !== undefined) idMap.set(String(n.id), id);
    const node = { id, type: NODE_TYPES.includes(n.type) ? n.type : 'note', title, summary };
    if (/^\d{4}-\d{2}-\d{2}$/.test(n.date || '')) node.date = n.date;
    const tags = (Array.isArray(n.tags) ? n.tags : []).map(t => clip(t, 60)).filter(Boolean).slice(0, 10);
    if (tags.length) node.tags = tags;
    pack.nodes.push(node);
  }

  for (const e of Array.isArray(raw.edges) ? raw.edges : []) {
    const from = idMap.get(String(e && e.from)), to = idMap.get(String(e && e.to));
    const relation = clip(e && e.relation, 60);
    if (!from || !to || from === to || !relation || looksSecret(relation)) continue;
    pack.edges.push({ from, to, relation });
  }

  return { pack, skipped };
}

// Find the newest portmem-export file the browser saved (Downloads first, then Desktop, then here).
// Browsers rename repeats to "portmem-export (1).json", so match the start of the name.
function findExportFile({ home = require('os').homedir(), cwd = process.cwd() } = {}) {
  const fs = require('fs');
  const path = require('path');
  const dirs = [path.join(home, 'Downloads'), path.join(home, 'Desktop'), cwd];
  let best = null;
  for (const dir of dirs) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names) {
      if (!/^portmem-export.*\.(json|txt)$/i.test(name)) continue;
      const file = path.join(dir, name);
      const t = fs.statSync(file).mtimeMs;
      if (!best || t > best.t) best = { file, t };
    }
  }
  return best && best.file;
}

module.exports = { findExportFile, EXPORT_PROMPT, extractJson, fromExportAnswer };
