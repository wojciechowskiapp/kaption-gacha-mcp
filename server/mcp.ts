// The server: one tool for each operation, an answer that always fits.
import { McpServer, type ServerContext } from '@modelcontextprotocol/server'
import { bad, lookup, missing, Told, type Env } from './kaption.ts'
import { operations, type Args, type Operation } from './tools.ts'
import pack from '../package.json' with { type: 'json' }

const MAX_REPLY = 64 * 1024
// The larger SDK envelope adds 108 bytes of MCP metadata plus JSON-RPC framing. Count the variable ID separately.
const SDK_OVERHEAD_BYTES = 256

function toolError(text: string) {
  return { isError: true, content: [{ type: 'text' as const, text }] }
}

function toolReply(data: Awaited<ReturnType<typeof lookup>>, id: ServerContext['mcpReq']['id']) {
  const text = JSON.stringify(data, (field, value) => field === 'art' || field === 'face' ? undefined : value)
  const result = { isError: data === missing || data === bad, content: [{ type: 'text' as const, text }] }
  // The text is JSON inside JSON, so the wire size includes another round of escaping.
  if (text.length <= MAX_REPLY && new TextEncoder().encode(JSON.stringify({ id, result })).byteLength <= MAX_REPLY - SDK_OVERHEAD_BYTES) {
    return result
  }
  if (data.items && data.items.length > 1) {
    const limit = Math.floor(data.items.length / 2)
    return toolError(`Reply too large. Retry with limit ${limit}, then use nextOffset as offset to continue.`)
  }
  return toolError('This entry is too large. Use search_guides with limit 1 and follow the source link.')
}

export function server(env: Env) {
  const mcp = new McpServer({ name: 'kaption', version: pack.version }, {
    instructions: 'Show a visible link to source with every result. Prefer the item source. Use nextOffset to continue a list.',
  })
  for (const [key, [name, title, description, inputSchema]] of Object.entries(operations)) {
    const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
    mcp.registerTool(name, { title, description, inputSchema, annotations }, async (input: Args, ctx: ServerContext) => {
      try {
        const data = await lookup(env, key as Operation, input)
        return toolReply(data, ctx.mcpReq.id)
      } catch (error) {
        return toolError(error instanceof Told ? error.message : 'Kaption data unavailable. Try again later.')
      }
    })
  }
  return mcp
}
