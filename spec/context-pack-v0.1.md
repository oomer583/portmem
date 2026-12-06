# PortMem Context Pack — v0.1

A context pack is one JSON file that carries what an AI assistant knows about a person:
who they are, how they like to work, and the projects, decisions and events of their life
**together with the links between them** ("this decision came out of that event",
"this idea is part of that project").

Design goals:

1. **Links survive the move.** Most memory exports flatten everything into a list of facts.
   A pack keeps the graph.
2. **Works everywhere.** The same pack can be pasted as plain text into any assistant, uploaded
   as a file, or served live over MCP. MCP is an extra, never a requirement.
3. **Owned by the user.** A pack is a plain file. No account, no server, no vendor.
4. **No secrets.** Passwords, tokens and API keys are refused by the validator.

## Top-level object

| Field | Type | Required | Meaning |
|---|---|---|---|
| `portmem` | string | yes | Format version. Always `"0.1"` for this spec. |
| `created` | string | yes | ISO 8601 timestamp when the pack was written. |
| `source` | object | yes | Where the memory came from (see below). |
| `profile` | object | no | The short core that should always be given to an assistant. |
| `nodes` | array | yes | Memory items. May be empty. |
| `edges` | array | yes | Directed, named links between nodes. May be empty. |

### `source`

| Field | Type | Required | Meaning |
|---|---|---|---|
| `kind` | string | yes | One of `octo-arms`, `export-prompt`, `chatgpt-export`, `claude-export`, `manual`. |
| `name` | string | no | Human label, e.g. `"Jarvis"` or `"ChatGPT"`. |
| `exported` | string | no | ISO 8601 timestamp of the original export. |

### `profile`

| Field | Type | Meaning |
|---|---|---|
| `summary` | string (≤ 1500) | Who the person is, in a few sentences. |
| `preferences` | string[] (≤ 50, each ≤ 300) | How they like answers: language, tone, format. |
| `rules` | string[] (≤ 50, each ≤ 300) | Hard rules the assistant must follow. |

### Node

| Field | Type | Required | Meaning |
|---|---|---|---|
| `id` | string | yes | Unique inside the pack. `[A-Za-z0-9_-]{1,40}`. |
| `type` | string | yes | `event`, `project`, `decision`, `idea`, `person`, `note`, `preference`, `fact`. |
| `title` | string (≤ 120) | yes | Short and searchable. |
| `summary` | string (≤ 1500) | yes | Understandable on its own. |
| `tags` | string[] (≤ 10) | no | Free tags. |
| `date` | string | no | `YYYY-MM-DD`, the date of the thing itself. |

### Edge

| Field | Type | Required | Meaning |
|---|---|---|---|
| `from` | string | yes | Source node id. |
| `to` | string | yes | Target node id. |
| `relation` | string (≤ 60) | yes | Plain words: `part of`, `led to`, `replaced by`, `uses`. |
| `date` | string | no | `YYYY-MM-DD` when the link was made. |

## Validation rules

- Node ids are unique; every edge points at existing nodes; no edge points from a node to itself.
- Length limits above are enforced.
- Any string that looks like a secret (API keys, bot tokens, private keys, `password=...`) makes the pack invalid.
- Unknown top-level fields are kept but ignored, so future versions can add fields.

## Plain-text rendering

When an assistant has no MCP support, the pack is rendered to Markdown: the profile first,
then nodes grouped by type, each followed by its links written as
`→ led to → [m12] Title`. A character budget can be set; the renderer keeps the profile,
then the most connected and most recent nodes, and says how many were left out.
