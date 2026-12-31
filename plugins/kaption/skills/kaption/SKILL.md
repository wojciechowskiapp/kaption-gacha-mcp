---
name: kaption
description: >-
  Look up current facts about Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Wuthering Waves, Arknights: Endfield, Silver Palace and Neverness to Everness. Use for questions about banners, events, redeem codes, character builds, teams, tier lists, banner history, endgame seasons, quests, pull odds, or whether a game is available in Polish. Check list_games for the data each game has.
---

# Game facts from Kaption

These games change every few weeks, so look a fact up instead of answering from memory.

| The player asks about | Tool |
|---|---|
| what is on now, what comes next, when something ends | `get_schedule` |
| codes to redeem | `get_codes` |
| a build, weapons, stats, what to level, teams | `find_characters` for the slug, then `get_character` |
| who is good, who is better | `get_tier_list` |
| when a character last had a banner | `get_banner_history` |
| the chance to get a character | `calculate_pull_odds` |
| Spiral Abyss, Memory of Chaos, Shiyu Defense and other endgame modes | `get_endgame` |
| a quest | `find_quests` |
| a game's Polish version or fan translation | `find_polish_games` |
| anything else, for example a map or a puzzle | `search_guides` |

Game IDs are `genshin`, `starrail`, `zzz`, `wuwa`, `endfield`, `silverpalace` and `nte`. Use `get_codes` for NTE. For Silver Palace, check the build page for Motives and Trinkets.

How to answer:

- Give the link from `source` with the fact.
- Times are UTC. Convert them to the player's time zone when you know it, and say which zone you used.
- An empty list means Kaption has nothing for it. Say so and do not fill the gap from memory.
- A tier is Kaption's opinion for one version. Name the version.
- The server only reads. It cannot see the player's account in the game or redeem a code.
