// The MCP server behind https://api.kaption.one/mcp. It answers one request at a time and keeps no session.
import { createMcpHandler, isLegacyRequest, McpServer, type ServerContext, WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/server'
import { operations, type Args, type Operation } from './tools'
// lookup() reads the same rows as the JSON API. It is part of the Kaption website and is not in this repository.
import { bad, developerError, lookup, missing, type Env } from './kaption'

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
  if ('items' in data && data.items.length > 1) {
    const limit = Math.floor(data.items.length / 2)
    return toolError(`Reply too large. Retry with limit ${limit}, then use nextOffset as offset to continue.`)
  }
  return toolError('This entry is too large. Use search_kaption with limit 1 and follow the source link.')
}

function server(env: Env) {
  const mcp = new McpServer({ name: 'kaption', version: '1.0.0' }, {
    instructions: 'Show a visible link to source with every result. Prefer the item source. Use nextOffset to continue a list.',
  })
  for (const [key, [name, description, inputSchema]] of Object.entries(operations)) {
    if (!name) continue
    const annotations = { readOnlyHint: true, destructiveHint: false }
    mcp.registerTool(name, { description, inputSchema, annotations }, async (input: Args, ctx: ServerContext) => {
      try {
        const data = await lookup(env, key as Operation, input)
        return toolReply(data, ctx.mcpReq.id)
      } catch (error) {
        console.error(developerError(name, error))
        return toolError('Kaption data unavailable. Try again later.')
      }
    })
  }
  return mcp
}

export async function exchange(env: Env, request: Request, parsedBody: unknown) {
  // The SDK's default legacy fallback uses SSE even in JSON mode. Keep both versions single-response.
  if (await isLegacyRequest(request, parsedBody)) {
    const legacy = server(env)
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await legacy.connect(transport)
    try {
      return await transport.handleRequest(request, { parsedBody })
    } finally {
      await legacy.close()
    }
  }
  const handler = createMcpHandler(() => server(env), { legacy: 'reject', responseMode: 'json', maxSubscriptions: 0 })
  try {
    return await handler.fetch(request, { parsedBody })
  } finally {
    await handler.close()
  }
}
