# Security

Found a way to read somebody else's data, get past the limits or misuse the sign-in? Please [report it privately](https://github.com/wojciechowskiapp/kaption-gacha-mcp/security/advisories/new) or write to contact@kaption.one. Don't open a public issue.

Tell us what you did, what you got and when. Test only with your own account, and stop when you see data that is not yours. We answer within a few days and say when it is fixed.

## What is covered

- `https://api.kaption.one`: the MCP server, the JSON API and the sign-in ([`hosted/`](./hosted))
- the server you run yourself ([`server/`](./server))
- the plugin ([`plugins/kaption`](./plugins/kaption))

The latest version is the one we fix.

## Good to know

- Every tool only reads public game data. None writes, deletes or sends anything.
- An API key starts with `kpt_`. If yours got out, revoke it at [kaption.one/developers/keys](https://kaption.one/developers/keys/). It stops working at once.
