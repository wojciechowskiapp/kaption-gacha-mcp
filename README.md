# Kaption for Claude and Codex

Ask your assistant about Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Wuthering Waves and Arknights: Endfield. It looks up banners, redeem codes, character builds, tier lists, banner history, endgame seasons and quests on [Kaption](https://kaption.one) and gives you the page it read.

- "Which Star Rail banner ends first?"
- "What should I level first on Mavuika?"
- "I have 80 pulls and 20 pity. What are my chances?"

It is free. You sign in with your Kaption account (Google or Discord) once.

## Claude Code

```bash
claude plugin marketplace add wojciechowskiapp/kaption-mcp
claude plugin install kaption@kaption
```

Then type `/mcp`, choose Kaption and sign in.

## Codex

```bash
codex plugin marketplace add wojciechowskiapp/kaption-mcp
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
| `whats_on` | Which banners and events run now, what comes next and when it ends |
| `get_codes` | Codes you can still redeem, with their rewards |
| `find_characters`, `get_character` | A character's build: weapons, sets, stats, what to level, teams |
| `tier_list` | Kaption's ratings and the reason for each |
| `banner_history` | When a character last had a banner |
| `pull_odds` | The chance to get a character with the pulls you have |
| `endgame` | The current season of each endgame mode and what it favours |
| `find_quests` | Quests and their guides |
| `polish_games` | Whether a game has Polish text |
| `search_kaption`, `list_games` | Everything else on the site |

All of them only read. Game IDs are `genshin`, `starrail`, `zzz`, `wuwa` and `endfield`.

## The code

[`server/`](./server) is the code of the MCP server itself: the list of tools and the way it answers. It runs at `api.kaption.one`. Sign-in, limits and the database behind it are part of the Kaption website and are not here, so the folder is for reading and does not start on its own. The plugin is in [`plugins/kaption`](./plugins/kaption).

## Discord bots, stream overlays and scripts

The same data is a JSON API: [kaption.one/developers](https://kaption.one/developers/).

## What it can and cannot do

The server only reads what is on kaption.one. It does not see your account in any game, does not redeem codes and changes nothing. Limits: 60 calls a minute and 5,000 a day for an account.

Kaption is not affiliated with HoYoverse, Kuro Games or GRYPHLINE.

## Privacy

The server gets the question your assistant asks the tool, for example a character's name, and counts the call against your limit. It never gets the rest of your conversation. Details: [kaption.one/privacy](https://kaption.one/privacy/).

Found a problem? [Open an issue](https://github.com/wojciechowskiapp/kaption-mcp/issues). For anything about security use a [private report](https://github.com/wojciechowskiapp/kaption-mcp/security/advisories/new).

## Licence

[MIT](./LICENSE) for the files in this repository. The data is free to use with a visible link to the Kaption page it comes from.
