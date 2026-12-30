// Starts the real server and talks to it the way a client does. A small local API stands in for api.kaption.one.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createInterface } from 'node:readline'
import { after, test } from 'node:test'

const asked: string[] = []
const api = createServer((req, res) => {
  asked.push(`${req.headers.authorization} ${req.url}`)
  res.writeHead(req.url!.includes('/nobody') ? 404 : 200, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ items: [{ name: 'Furina', source: 'https://kaption.one/' }] }))
}).listen(0)
await new Promise(done => api.once('listening', done))
const { port } = api.address() as { port: number }
const child = spawn(process.execPath, [new URL('index.ts', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')], {
  env: { ...process.env, KAPTION_KEY: 'kpt_test', KAPTION_API: `http://127.0.0.1:${port}` }, stdio: ['pipe', 'pipe', 'inherit'],
})
after(() => { child.kill(); api.close() })
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
let id = 0
async function call(method: string, params: object = {}) {
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n')
  return JSON.parse((await lines.next()).value!).result
}

test('a client connects, sees every tool and gets answers', async () => {
  await call('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n')
  const { tools } = await call('tools/list')
  assert.equal(tools.length, 12)
  for (const tool of tools) {
    assert.ok(tool.title && tool.annotations.readOnlyHint, tool.name)
    for (const [name, field] of Object.entries<{ description?: string }>(tool.inputSchema.properties)) assert.ok(field.description, `${tool.name}: ${name}`)
  }
  const tool = (name: string, args: object) => call('tools/call', { name, arguments: args })
  assert.match((await tool('find_characters', { game: 'genshin', q: 'furina' })).content[0].text, /Furina/)
  assert.equal((await tool('get_character', { game: 'zzz', slug: 'nobody' })).isError, true)
  await tool('search_guides', { q: 'abyss', game: 'genshin' })
  await tool('calculate_pull_odds', { game: 'wuwa', pulls: 80, guaranteed: true })
  assert.deepEqual(asked, [
    'Bearer kpt_test /v1/genshin/characters?q=furina', 'Bearer kpt_test /v1/zzz/characters/nobody',
    'Bearer kpt_test /v1/search?game=genshin&q=abyss', 'Bearer kpt_test /v1/wuwa/pull-odds?guaranteed=true&pulls=80',
  ])
})
