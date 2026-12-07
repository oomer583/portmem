# PortMem

**Carry your AI memory, with the links between memories, from any assistant to any other.**

When you switch from one AI assistant to another, you start from zero. The import tools that exist
turn your memory into a flat summary and only work in one direction, into their own product.
What gets lost is the most useful part: *how things connect*. This decision came out of that event.
This idea belongs to that project. This person gave feedback on that thing.

PortMem moves your memory as a small graph:

1. **Get it out of any assistant.** No API and no MCP needed: paste one prompt into your old assistant
   (`portmem prompt`), copy the answer back (`portmem from-answer`). Or read a memory store directly
   ([Octo-Arms](https://github.com/oomer583/Octo-arms-mcp) today; more adapters coming).
2. **Keep it as one open file**, a *context pack* ([spec](spec/context-pack-v0.1.md)): items, links and a short profile.
   Secrets are refused.
3. **Give it to any assistant**, in one of two ways:
   - **Paste** (works everywhere): `portmem render` turns the pack into Markdown, with an optional size budget,
     for any chat, custom instructions or project.
   - **Connect over MCP** (`portmem serve`): the assistant reads and writes the pack live.

**Try it in your browser, no install:** [PortMem Playground](https://oomer583.github.io/portmem/): load a demo memory or your own export, watch the exact tool calls an assistant makes, and follow the links behind a decision. Nothing is uploaded.

## The prompt: take your memory out of any assistant

No install needed.

### Step 1: Copy this prompt into the assistant you are leaving

Works in ChatGPT, Gemini, Claude, Grok and others.

It leaves out personal details such as health, family and income. Want them in your memory too? Delete the line that starts with "Leave out personal details" before pasting.

````text
I am moving to another AI assistant and want to take what you know about me with me.

Write everything you remember about me from our conversations and your memory as JSON. If you can create files, give it as a downloadable file named portmem-export.json; otherwise as ONE JSON code block and nothing else. Use exactly this shape:

```json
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
```

Rules:
- "type" is one of: event, project, decision, idea, person, note, preference, fact.
- Add an edge whenever two items are connected: a decision that came from an event ("led to"), a task that belongs to a project ("part of"), a tool a project uses ("uses"), something that replaced something else ("replaced by"). The links matter as much as the items.
- "date" is when the thing happened. Leave it out if you do not know it; never use today's date as a placeholder. Do not invent facts.
- Never include passwords, API keys, tokens, addresses, phone numbers or e-mail addresses.
- Leave out personal details: health and medical information, body measurements, income and money, family matters and daily routines.
# Want those personal details in your memory too? Delete the line above before pasting.
````

### Step 2: Turn the answer into a memory file

If the assistant gave you a file, it is already in your Downloads folder. If it gave you a code block, copy it into a file named `portmem-export.txt` in Downloads. Then run:

```bash
npx -y github:oomer583/portmem from-answer -o pack.json --name ChatGPT
```

It finds the newest `portmem-export` file in Downloads or Desktop by itself. A file somewhere else? Put its path after `from-answer`.

### Step 3: Paste your memory into any other assistant

This makes `context.md`, a text you can paste into any chat, custom instructions or project:

```bash
npx -y github:oomer583/portmem render pack.json --max-chars 12000 -o context.md
```

### Or: keep it as live memory in your apps

```bash
npx -y github:oomer583/portmem install --memory pack.json
```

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
npx -y github:oomer583/portmem install
```

Finds the MCP apps on your computer (Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, Gemini CLI, Codex) and adds PortMem
to each in its own format. Other servers in those files are kept, each file is backed up first (`*.before-portmem`),
and files it cannot read safely are skipped, not rewritten. Memory goes to `~/.portmem/pack.json` (change with `--memory`).
Undo with `npx -y github:oomer583/portmem uninstall`; your memory file stays.
Every command: `npx -y github:oomer583/portmem --help`. Newest version: `npx -y github:oomer583/portmem update`.

Only want it in one app? Use `--only <id>`:

#### Claude Desktop

```bash
npx -y github:oomer583/portmem install --only claude-desktop
```

#### Claude Code

```bash
npx -y github:oomer583/portmem install --only claude-code
```

#### Cursor

```bash
npx -y github:oomer583/portmem install --only cursor
```

#### VS Code

```bash
npx -y github:oomer583/portmem install --only vscode
```

#### Windsurf

```bash
npx -y github:oomer583/portmem install --only windsurf
```

#### Gemini CLI

```bash
npx -y github:oomer583/portmem install --only gemini-cli
```

#### Codex

```bash
npx -y github:oomer583/portmem install --only codex
```

Several at once: `--only cursor,vscode`.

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

## From source (developers)

To move your memory, use [the prompt steps](#the-prompt-take-your-memory-out-of-any-assistant) above.
To work on PortMem itself: needs Node 18.15 or newer, no dependencies.

```bash
git clone https://github.com/oomer583/portmem
cd portmem
npm test
```

Import an [Octo-Arms](https://github.com/oomer583/Octo-arms-mcp) memory file:

```bash
node bin/portmem.js from-octo memory.json -o pack.json --name Jarvis
```

Check a pack:

```bash
node bin/portmem.js validate pack.json
```

## Roadmap

- **Attachments by reference:** an item can point to a file or link (a design doc, a screenshot), so the assistant knows where to look.
- **Carry the files themselves:** small files travel inside the pack, so moving to a new assistant brings the documents too.
- **More import adapters:** ChatGPT `conversations.json` and other exports.
- **Easier remote setup** for web assistants (sign-in instead of copying a token).

## Status

Early (v0.1), built for the BUILD 4 ALL hackathon (December 2026), with AI-assisted coding.
