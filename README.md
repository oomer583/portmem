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
3. **Give it to any assistant**, in one of two ways:
   - **Paste** (works everywhere): `portmem render` turns the pack into Markdown, with an optional size budget,
     for any chat, custom instructions or project.
   - **Connect over MCP** (`portmem serve`): the assistant reads and writes the pack live.

## A prompt carries you. MCP remembers you.

Pasting is a one-time copy that starts going stale the moment you paste it. Over MCP the pack stays alive:

| | Paste | MCP |
| --- | --- | --- |
| How much it can hold | What fits in one message | Thousands of items; only the relevant ones are fetched |
| "Why did I decide this?" | The assistant has to guess from flat text | It follows the links: decision → came from → event → part of → project |
| New things you learn | Lost when the chat ends | Written back into the pack, already linked |
| Two assistants at once | Two copies that drift apart | Both read and write the same file |

Tools the server gives the assistant: `portmem_profile`, `portmem_search`, `portmem_get` (with `depth: 2` to follow a chain),
`portmem_remember` (refuses secrets and duplicates) and `portmem_link`.

### Connect it: one command, every app

```bash
npx github:oomer583/portmem install
```

Finds the MCP apps on your computer (Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, Gemini CLI, Codex) and adds PortMem
to each in its own format. Other servers in those files are kept, each file is backed up first (`*.before-portmem`),
and files it cannot read safely are skipped, not rewritten. Memory goes to `~/.portmem/pack.json` (change with `--memory`).
Undo with `npx github:oomer583/portmem uninstall`; your memory file stays.

#### Only want it in one app? Use `--only <id>`:

##### Claude Desktop

```bash
npx github:oomer583/portmem install --only claude-desktop
```

##### Claude Code

```bash
npx github:oomer583/portmem install --only claude-code
```

##### Cursor

```bash
npx github:oomer583/portmem install --only cursor
```

##### VS Code

```bash
npx github:oomer583/portmem install --only vscode
```

##### Windsurf

```bash
npx github:oomer583/portmem install --only windsurf
```

##### Gemini CLI

```bash
npx github:oomer583/portmem install --only gemini-cli
```

##### Codex

```bash
npx github:oomer583/portmem install --only codex
```

Several at once: `--only cursor,vscode`.

### Connect it: one click (Claude Desktop)

Download `portmem-0.1.0.mcpb` and double-click it (or drag it into Claude Desktop), click **Install**, pick a folder
for your memory. Nothing to copy, no tunnel, no key. To build the file yourself: `npx @anthropic-ai/mcpb pack . portmem-0.1.0.mcpb`.

### Connect it by hand (local, stdio)

Claude Desktop (`claude_desktop_config.json`) or Cursor (`.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "portmem": {
      "command": "node",
      "args": ["/full/path/to/portmem/bin/portmem.js", "serve", "/full/path/to/pack.json"]
    }
  }
}
```

If the pack file does not exist yet, it is created on the first `portmem_remember`.
### Connect it (remote, HTTP)

ChatGPT, Gemini and Grok custom connectors need a public HTTPS address. Run the HTTP server on a machine
you own and expose it with a tunnel (ngrok, Cloudflare Tunnel...):

```bash
export PORTMEM_TOKEN=$(node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))")
node bin/portmem.js serve-http pack.json --port 8787     # listens on 127.0.0.1 only
ngrok http 8787
```

- Clients that can send headers: `https://<tunnel>/mcp` with `Authorization: Bearer <token>`.
- Clients that only take a URL: `https://<tunnel>/mcp/<token>`. Treat this URL like a password.

**Already running another server behind your one free tunnel?** Put PortMem in front of it:

```bash
node bin/portmem.js serve-http pack.json --port 8787 --forward http://127.0.0.1:3333
ngrok http 8787      # instead of: ngrok http 3333
```

PortMem answers `https://<tunnel>/portmem/mcp/<token>`; every other request is streamed unchanged
to the server on port 3333, so its address keeps working.

Every request without the right token gets 401. The server listens on localhost by default, so only the tunnel reaches it.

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
