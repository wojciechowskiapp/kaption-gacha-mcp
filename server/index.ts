// Runs the server on your computer: KAPTION_KEY=kpt_... node server/index.ts
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { server } from './mcp.ts'

serveStdio(() => server({ KAPTION_KEY: process.env.KAPTION_KEY, KAPTION_API: process.env.KAPTION_API }))
