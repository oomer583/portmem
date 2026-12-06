'use strict';
// MCP over stdio: newline-delimited JSON-RPC. For local clients such as Claude Desktop and Cursor.
// Nothing but protocol messages may go to stdout; logs go to stderr.

const readline = require('readline');
const { Store } = require('../store');
const { makeTools, handle } = require('./tools');

function serveStdio(packFile, { input = process.stdin, output = process.stdout } = {}) {
  const tools = makeTools(new Store(packFile));
  const rl = readline.createInterface({ input, terminal: false });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch {
      output.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n');
      return;
    }
    const res = await handle(tools, msg);
    if (res) output.write(JSON.stringify(res) + '\n');
  });
  return rl;
}

module.exports = { serveStdio };
