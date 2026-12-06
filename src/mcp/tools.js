'use strict';
// MCP tool definitions over a Store. Shared by the stdio and HTTP transports.
// Descriptions tell the model WHEN to use each tool, which matters more than the schema.

const { NODE_TYPES } = require('../pack');

function asText(v) {
  return typeof v === 'string' ? v : JSON.stringify(v, null, 2);
}

function makeTools(store) {
  return [
    {
      name: 'portmem_profile',
      description: 'Return who the user is, how they like answers, and their rules. Call this once at the start of a conversation.',
      inputSchema: { type: 'object', properties: {} },
      handler: () => store.profile(),
    },
    {
      name: 'portmem_search',
      description: "Search the user's memory and get a short list of matching items (id, type, title, date, number of links). Use it whenever the user refers to something from the past ('my project', 'what we decided'). An empty query returns the newest items. Then open the right item with portmem_get.",
      inputSchema: { type: 'object', properties: {
        query: { type: 'string', description: 'Words to look for; empty = newest' },
        type: { type: 'string', enum: NODE_TYPES },
        limit: { type: 'number', description: '1-25, default 8' } } },
      handler: (a) => store.search(a).map(n => n.id + ' [' + n.type + '] ' + n.title + (n.date ? ' (' + n.date + ')' : '') + ' - ' + n.links + ' links').join('\n') || 'Nothing found.',
    },
    {
      name: 'portmem_get',
      description: "Open one item with everything it is linked to. Use depth 2 to follow the chain one step further, e.g. to answer 'why did I decide this?' (decision -> came from -> event -> part of -> project).",
      inputSchema: { type: 'object', properties: {
        id: { type: 'string' },
        depth: { type: 'number', description: '1 or 2, default 1' } }, required: ['id'] },
      handler: (a) => store.get(a),
    },
    {
      name: 'portmem_remember',
      description: "Save something new about the user and link it to existing items. Only when the user asks you to remember it, or agrees when you ask. Search first to avoid duplicates. Never store passwords, keys, tokens, addresses or phone numbers.",
      inputSchema: { type: 'object', properties: {
        type: { type: 'string', enum: NODE_TYPES },
        title: { type: 'string', description: 'Short and searchable, max 120 characters' },
        summary: { type: 'string', description: 'Understandable on its own, max 1500 characters' },
        tags: { type: 'array', items: { type: 'string' } },
        date: { type: 'string', description: 'YYYY-MM-DD of the thing itself; empty = today' },
        links: { type: 'array', items: { type: 'object', properties: {
          target: { type: 'string' }, relation: { type: 'string', description: 'e.g. part of, led to, uses' } }, required: ['target', 'relation'] } } },
        required: ['type', 'title', 'summary'] },
      handler: (a) => store.remember(a),
    },
    {
      name: 'portmem_link',
      description: 'Connect two existing items with a named relation (from -> relation -> to).',
      inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, relation: { type: 'string' } }, required: ['from', 'to', 'relation'] },
      handler: (a) => store.link(a),
    },
  ];
}

// JSON-RPC handling, transport-agnostic. Returns a response object or null for notifications.
async function handle(tools, msg) {
  const { id, method, params = {} } = msg || {};
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (id === undefined || id === null) return null; // notification, e.g. notifications/initialized
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'portmem', version: '0.1.0' },
        instructions: 'This server holds the user\'s portable memory. Call portmem_profile at the start, portmem_search when the user refers to the past, and portmem_remember only with the user\'s consent.',
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = tools.find(t => t.name === params.name);
      if (!tool) return fail(-32602, 'Unknown tool: ' + params.name);
      try {
        const result = await tool.handler(params.arguments || {});
        return reply({ content: [{ type: 'text', text: asText(result) }] });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true });
      }
    }
    default:
      return fail(-32601, 'Method not found: ' + method);
  }
}

module.exports = { makeTools, handle };
