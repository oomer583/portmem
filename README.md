# PortMem

**Carry your AI memory, with the links between memories, from any assistant to any other.**

When you switch from one AI assistant to another, you start from zero. The import tools that exist
turn your memory into a flat summary and only work in one direction, into their own product.
What gets lost is the most useful part: *how things connect*. This decision came out of that event.
This idea belongs to that project. This person gave feedback on that thing.

PortMem moves your memory as a small graph:

1. **Get it out of any assistant.** No API and no MCP needed: paste one prompt into your old assistant
   (`portmem prompt`), copy the answer back (`portmem from-answer`). Or read a memory store directly
   (Octo-Arms / Jarvis today; more adapters coming).
2. **Keep it as one open file**, a *context pack* ([spec](spec/context-pack-v0.1.md)): items, links and a short profile.
   Secrets are refused.
3. **Give it to any assistant.** Paste the Markdown rendering (`portmem render`, with an optional size budget)
   into any chat, custom instructions or project. Live search over MCP is planned for assistants that support it.

## Quick start

Needs Node 18.15 or newer. No dependencies.

```bash
node bin/portmem.js prompt                      # copy this into your old assistant
node bin/portmem.js from-answer answer.txt -o pack.json --name ChatGPT
node bin/portmem.js render pack.json --max-chars 12000 -o context.md
```

From an Octo-Arms memory file:

```bash
node bin/portmem.js from-octo memory.json -o pack.json --name Jarvis
node bin/portmem.js validate pack.json
```

Run the tests with `npm test`.

## Status

Early (v0.1), built for the BUILD 4 ALL hackathon (December 2026), with AI-assisted coding.
