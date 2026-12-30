# Kaption Gacha MCP: a Genshin Impact MCP server for Claude, Codex and ChatGPT

[![Kaption on Glama](https://glama.ai/mcp/servers/wojciechowskiapp/kaption-mcp/badges/score.svg)](https://glama.ai/mcp/servers/wojciechowskiapp/kaption-mcp)

Ask your assistant about Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Wuthering Waves and Arknights: Endfield. It looks up banners, redeem codes, character builds, tier lists, banner history, endgame seasons and quests on [Kaption](https://kaption.one) and gives you the page it read.

- "Which Star Rail banner ends first?"
- "What should I level first on Mavuika?"
- "I have 80 pulls and 20 pity. What are my chances?"

It is free. You sign in with your Kaption account (Google or Discord) once.

## Claude Code

```bash
claude plugin marketplace add wojciechowskiapp/kaption-gacha-mcp
claude plugin install kaption@kaption
```

Then type `/mcp`, choose Kaption and sign in.

## Codex

```bash
codex plugin marketplace add wojciechowskiapp/kaption-gacha-mcp
```

Open the plugin directory, install Kaption and sign in. To add only the server:

```bash
codex mcp add kaption --url https://api.kaption.one/mcp
codex mcp login kaption
```

## Claude on the web and desktop, VS Code and other clients

The server's address is `https://api.kaption.one/mcp` (Streamable HTTP). Steps for each client: [kaption.one/developers/mcp](https://kaption.one/developers/mcp/).

## The tools

| Tool | What it answers |
|---|---|
| `get_schedule` | Which banners and events run now, what comes next and when it ends |
| `get_codes` | Codes you can still redeem, with their rewards |
| `find_characters`, `get_character` | A character's build: weapons, sets, stats, what to level, teams |
| `get_tier_list` | Kaption's ratings and the reason for each |
| `get_banner_history` | When a character last had a banner |
| `calculate_pull_odds` | The chance to get a character with the pulls you have |
| `get_endgame` | The current season of each endgame mode and what it favours |
| `find_quests` | Quests and their guides |
| `find_polish_games` | Whether a game has Polish text |
| `search_guides`, `list_games` | Everything else on the site |

All of them only read. Game IDs are `genshin`, `starrail`, `zzz`, `wuwa` and `endfield`.

Writing your own bot, overlay or app? The same data comes as JSON: [Genshin Impact API](https://github.com/wojciechowskiapp/kaption-gacha-api), with the reference and ready examples.

## The code

Everything is open source.

| Folder | What is in it |
|---|---|
| [`server/`](./server) | An MCP server you can run yourself. It asks the public API with your key |
| [`hosted/`](./hosted) | The code behind `api.kaption.one`: the MCP server, the JSON API, sign-in (OAuth), keys and limits |
| [`plugins/kaption`](./plugins/kaption) | The plugin for Claude and Codex |

To run your own you need Node 24 and a [free key](https://kaption.one/developers/keys/):

```bash
git clone https://github.com/wojciechowskiapp/kaption-gacha-mcp
cd kaption-gacha-mcp && npm install
claude mcp add kaption-local --env KAPTION_KEY=kpt_your_key -- node "$(pwd)/server/index.ts"
```

```mermaid
flowchart LR
  A[Claude, Codex, ChatGPT] -->|OAuth or a key| B[api.kaption.one/mcp]
  D[Your copy of server/] -->|your key| C[api.kaption.one/v1]
  B --> E[Limits: 60 a minute, 5,000 a day]
  C --> E
  E --> F[Game data from kaption.one]
```

`hosted/` runs on Cloudflare Workers inside the Kaption website, so it does not start on its own. [`hosted/site.ts`](./hosted/site.ts) lists what it takes from the website.

## Privacy

The server gets the question your assistant asks the tool, for example a character's name, and counts the call against your limit. It never gets the rest of your conversation. Details: [kaption.one/privacy](https://kaption.one/privacy/).

Found a problem? [Open an issue](https://github.com/wojciechowskiapp/kaption-gacha-mcp/issues). For anything about security use a [private report](https://github.com/wojciechowskiapp/kaption-gacha-mcp/security/advisories/new).

## Licence

[MIT](./LICENSE) for the files in this repository. The data is free to use with a visible link to the Kaption page it comes from.
