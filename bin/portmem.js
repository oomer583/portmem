#!/usr/bin/env node
'use strict';
// PortMem command line. No dependencies.
//
//   portmem prompt                         print the export prompt to paste into your old assistant
//   portmem from-answer [answer.txt] [-o pack.json] [--name ChatGPT]   no file: newest portmem-export in Downloads/Desktop
//   portmem from-octo <memory.json>  [-o pack.json] [--name Jarvis]
//   portmem validate <pack.json>
//   portmem render <pack.json> [--max-chars 12000] [-o context.md]
//   portmem install [--memory pack.json] [--only cursor,vscode]   add PortMem to every MCP client on this computer
//   portmem uninstall                      remove it again (your memory file is kept)
//   portmem update                         get the newest code from GitHub (alias: upgrade, --update)
//   portmem help | --help | -h             show all commands;  portmem --version
//   portmem serve <pack.json>              run the MCP server over stdio (Claude Desktop, Cursor...)
//   portmem serve-http <pack.json> [--port 8787] [--host 127.0.0.1] [--forward http://127.0.0.1:3333]
//                                          MCP over HTTP; token from PORTMEM_TOKEN; --forward shares one tunnel

const fs = require('fs');
const { validate } = require('../src/pack');
const { fromOctoArms } = require('../src/adapters/octo-arms');
const { EXPORT_PROMPT, fromExportAnswer, findExportFile } = require('../src/adapters/export-prompt');
const { renderMarkdown } = require('../src/render/markdown');

function opt(args, flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

function out(args, text) {
  const file = opt(args, '-o');
  if (file) { fs.writeFileSync(file, text, 'utf8'); console.error('Wrote ' + file); }
  else process.stdout.write(text + (text.endsWith('\n') ? '' : '\n'));
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Error('Could not read ' + file + ': ' + e.message); }
}

function finish(args, { pack, skipped }) {
  const v = validate(pack);
  if (!v.ok) throw new Error('Produced an invalid pack:\n  ' + v.errors.join('\n  '));
  out(args, JSON.stringify(pack, null, 2));
  console.error(pack.nodes.length + ' items, ' + pack.edges.length + ' links' + (skipped ? ', ' + skipped + ' skipped (empty or looked like a secret)' : '') + '.');
}

const HELP = `PortMem: carry your AI memory, with its links, to any assistant.

Usage: portmem <command> [options]     (or: npx -y github:oomer583/portmem <command>)

Move your memory
  prompt                          Print the prompt to paste into the assistant you are leaving
  from-answer [answer.txt]        Turn that assistant's answer into a memory file
                                  No file given: uses the newest portmem-export file
                                  in Downloads or Desktop.   -o pack.json   --name ChatGPT
  render <pack.json>              Make a text you can paste into any assistant
                                  --max-chars 12000   -o context.md
  from-octo <memory.json>         Import an Octo-Arms memory file   -o pack.json
  validate <pack.json>            Check a memory file

Connect it to your AI apps
  install                         Add PortMem to every MCP app on this computer
                                  --memory pack.json   --only cursor,vscode
                                  Apps: claude-desktop, claude-code, cursor, vscode,
                                        windsurf, gemini-cli, codex
  uninstall                       Remove it from all apps (your memory file is kept)

Run the server yourself
  serve <pack.json>               MCP over stdio (what the apps start)
  serve-http <pack.json>          MCP over HTTP for remote apps; token in PORTMEM_TOKEN
                                  --port 8787   --host 127.0.0.1   --forward http://127.0.0.1:3333

Keep it up to date
  update                          Get the newest version from GitHub (also: upgrade, --update)
  --version                       Show the installed version

  help, --help, -h                Show this menu

Add -o <file> to write output to a file.  More: https://github.com/oomer583/portmem`;

function main(argv) {
  const [cmd, file, ...rest] = argv;
  const args = [file, ...rest];
  switch (cmd) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      return 0;
    case '--version':
    case '-v':
    case 'version': {
      const v = require('../src/update').version();
      console.log('portmem ' + v.version + (v.commit ? ' (' + v.commit + ')' : ''));
      return 0;
    }
    case 'update':
    case 'upgrade':
    case '--update':
    case '--upgrade': {
      console.log('Checking GitHub for a newer version...');
      const r = require('../src/update').update();
      if (!r.changed) console.log('Already up to date (' + r.after + ').');
      else console.log((r.before ? 'Updated ' + r.before + ' -> ' + r.after : 'Updated to ' + r.after) + '.\nRestart your AI apps (and the PortMem task on a server) to use the new version.');
      return 0;
    }
    case 'prompt':
      process.stdout.write(EXPORT_PROMPT + '\n');
      return 0;
    case 'from-answer': {
      let src = file && !file.startsWith('-') ? file : null;
      if (!src) {
        src = findExportFile();
        if (!src) throw new Error('No file given and no portmem-export file found in Downloads, Desktop or this folder.\nusage: portmem from-answer <answer.txt> [-o pack.json]');
        console.error('Using ' + src);
      }
      finish(args, fromExportAnswer(fs.readFileSync(src, 'utf8'), { name: opt(args, '--name') }));
      return 0;
    }
    case 'from-octo':
      if (!file) throw new Error('usage: portmem from-octo <memory.json> [-o pack.json]');
      finish(args, fromOctoArms(readJson(file), { name: opt(args, '--name') }));
      return 0;
    case 'validate': {
      if (!file) throw new Error('usage: portmem validate <pack.json>');
      const v = validate(readJson(file));
      if (v.ok) { console.log('Valid PortMem pack.'); return 0; }
      console.log('Invalid pack:\n  ' + v.errors.join('\n  '));
      return 1;
    }
    case 'render': {
      if (!file) throw new Error('usage: portmem render <pack.json> [--max-chars N]');
      const pack = readJson(file);
      const v = validate(pack);
      if (!v.ok) throw new Error('Invalid pack:\n  ' + v.errors.join('\n  '));
      const max = Number(opt(args, '--max-chars')) || Infinity;
      out(args, renderMarkdown(pack, { maxChars: max }));
      return 0;
    }
    case 'install': {
      const only = opt(argv, '--only');
      const r = require('../src/install').install({ memory: opt(argv, '--memory'), only: only && only.split(',') });
      for (const x of r.report) console.log((x.status === 'added' ? '  + ' : '    ') + x.client + ': ' + x.status + (x.reason ? ' (' + x.reason + ')' : ''));
      const added = r.report.filter(x => x.status === 'added').length;
      console.log(added ? '\nPortMem added to ' + added + ' app(s). Restart them to load it.\nYour memory file: ' + r.pack : '\nNo MCP apps found on this computer.');
      return 0;
    }
    case 'uninstall': {
      const r = require('../src/install').uninstall();
      for (const x of r.report) console.log('  - ' + x.client + ': ' + x.status + (x.reason ? ' (' + x.reason + ')' : ''));
      console.log('\nRemoved. Your memory is kept in ' + r.kept);
      return 0;
    }
    case 'serve': {
      if (!file) throw new Error('usage: portmem serve <pack.json>');
      require('../src/mcp/stdio').serveStdio(file);
      // Only for a person in a terminal: apps show anything on stderr as a warning.
      if (process.stdin.isTTY) console.error('PortMem MCP server running on stdio for ' + file);
      return 0;
    }
    case 'serve-http': {
      if (!file) throw new Error('usage: portmem serve-http <pack.json> [--port 8787] [--host 127.0.0.1]');
      require('../src/mcp/http').serveHttp(file, {
        port: Number(opt(args, '--port')) || 8787,
        host: opt(args, '--host') || '127.0.0.1',
        token: process.env.PORTMEM_TOKEN,
        forward: opt(args, '--forward'),
      });
      return 0;
    }
    default:
      console.log('Unknown command: ' + cmd + '\n');
      console.log(HELP);
      return 1;
  }
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error('Error: ' + e.message); process.exitCode = 1; }
}

module.exports = { main };
