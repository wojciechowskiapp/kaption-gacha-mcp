# Kaption Gacha MCP: Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Wuthering Waves, Arknights: Endfield, Silver Palace and Neverness to Everness

[![Kaption on Glama](https://glama.ai/mcp/servers/wojciechowskiapp/kaption-gacha-mcp/badges/score.svg)](https://glama.ai/mcp/servers/wojciechowskiapp/kaption-gacha-mcp)

Ask Claude, Codex or another assistant about the gacha games you play. It looks up banners, redeem codes, character builds, tier lists and endgame seasons on [Kaption](https://kaption.one) and gives you the page it read.

It is free. You sign in with your Kaption account (Google or Discord) once.

<p>
  <img src="https://kaption.one/og/bot/banners-genshin.jpg" width="49%" alt="Current Genshin Impact banners with the days they end">
  <img src="https://kaption.one/og/bot/banners-starrail.jpg" width="49%" alt="Current Honkai: Star Rail banners with the days they end">
  <img src="https://kaption.one/og/bot/banners-zzz.jpg" width="49%" alt="Current Zenless Zone Zero banners with the days they end">
  <img src="https://kaption.one/og/bot/banners-wuwa.jpg" width="49%" alt="Current Wuthering Waves banners with the days they end">
</p>

## What it knows about each game

| | Genshin | Star Rail | ZZZ | WuWa | Endfield | Silver Palace | NTE |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Working redeem codes | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Characters with builds | 130+ | 90+ | 60+ | 60+ | 30+ | 19 | |
| Tier list with reasons | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Current endgame season | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Banners and events | ✓ | ✓ | ✓ | ✓ | ✓ | | |
| News and patch notes | ✓ | ✓ | ✓ | ✓ | ✓ | | |
| Pull odds | ✓ | ✓ | ✓ | ✓ | | | |
| Past banners | ✓ | | | | | | |
| Quest guides | ✓ | | | | | | |

The endgame modes:

- **Genshin Impact:** Spiral Abyss, Imaginarium Theater, Stygian Onslaught
- **Honkai: Star Rail:** Memory of Chaos, Pure Fiction, Apocalyptic Shadow, Anomaly Arbitration
- **Zenless Zone Zero:** Shiyu Defense, Deadly Assault
- **Wuthering Waves:** Tower of Adversity, Whimpering Wastes, Endstate Matrix
- **Arknights: Endfield:** Umbral Monument, Echoes of War
- **Silver Palace:** Brainstorm

For more than 100 other games it can tell you whether they have Polish text.

## What to ask

- "Which Star Rail banner ends first, and who is on it?"
- "Which Zenless Zone Zero codes still work?"
- "What should I level first on Mavuika?"
- "Who are the best supports in Wuthering Waves, and why?"
- "What does this season of Memory of Chaos favour?"
- "I have 80 pulls and 20 pity in Genshin. What are my chances?"
- "What is on in Arknights: Endfield this week?"
- "Which Neverness to Everness codes work now?"

In ChatGPT the answer about banners, codes, builds, tier lists and pull odds comes with a card: the characters, the time left and a button for every code.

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

## ChatGPT

1. Open [Plugins](https://chatgpt.com/plugins), press **Add** and choose the custom MCP server.
2. Name it Kaption and paste `https://api.kaption.one/mcp` as the server address. Leave OAuth as the sign-in.
3. Tick the notice, create the plugin, connect it and sign in to Kaption.
4. In a new chat type `@Kaption` and ask your question.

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

All of them only read. Game IDs are `genshin`, `starrail`, `zzz`, `wuwa`, `endfield`, `silverpalace` and `nte`.

Writing your own bot, overlay or app? The same data comes as JSON: [Kaption Gacha API](https://github.com/wojciechowskiapp/kaption-gacha-api), with the reference and ready examples.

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
