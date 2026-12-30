import type { Env } from './site.ts'

export const MINUTE = 60
export const DAILY = 5000
const BLOCK = 10
const INTERVAL = 10 * 60000
const CHECKPOINT = 5000

type Counter = { minute: number; calls: number; day: string; today: number; month: string; thisMonth: number }
export type Usage = Counter & { denied?: 'rate_limited' | 'daily_limit'; retryAfter?: number }
export type CallLabel = { path: string; game?: string; mcp: boolean }
type Totals = Record<string, number>
type Report = {
  owner: string | null; day: string; due: number; dirty: boolean
  calls: number; mcp: number; minute: number; daily: number; unauthorized: number; paths: Totals; games: Totals
}

export function quota(env: Env, owner: string, operation: 'take' | 'peek' | 'erase', label?: CallLabel): Promise<Usage> {
  const ns = env.DEVELOPER_QUOTA!
  return ns.get(ns.idFromName(owner)).fetch('https://quota/' + operation, {
    method: 'POST', body: label && JSON.stringify({ owner, label }),
  }).then(r => {
    if (!r.ok) throw new Error('Quota unavailable')
    return r.json<Usage>()
  })
}

export async function countUnauthorized(env: Env) {
  const ns = env.DEVELOPER_QUOTA!
  const response = await ns.getByName('anonymous:401').fetch('https://quota/unauthorized', { method: 'POST' })
  if (!response.ok) throw new Error('Refusal count unavailable')
}

function dailyWrite(env: Env, r: Report) {
  if (!r.owner) {
    return env.DB.prepare('INSERT OR REPLACE INTO developer_unauthorized(day, refused) VALUES (?, ?)').bind(r.day, r.unauthorized)
  }
  // An alarm can be retried after D1 accepted the write. Replace totals and leave the key counter alone.
  return env.DB.prepare(`INSERT INTO developer_daily(user_id, day, calls, mcp, minute_refused, day_refused, paths, games)
    SELECT id, ?, ?, ?, ?, ?, ?, ? FROM users WHERE id = ?
    ON CONFLICT(user_id,day) DO UPDATE SET calls=excluded.calls, mcp=excluded.mcp,
      minute_refused=excluded.minute_refused, day_refused=excluded.day_refused, paths=excluded.paths, games=excluded.games`)
    .bind(r.day, r.calls, r.mcp, r.minute, r.daily, JSON.stringify(r.paths), JSON.stringify(r.games), r.owner)
}

// Every key and OAuth grant of one player spends the same allowance, across edge locations.
export class DeveloperQuota {
  private current?: Counter
  private reserved = 0
  private reports?: Report[]
  private checkpointAt = 0

  constructor(private state: DurableObjectState, private env: Env) {}

  private async pending() {
    return this.reports ??= await this.state.storage.get<Report[]>('reports') ?? []
  }

  private async record(now: number, owner: string | null, label?: CallLabel, denied?: Usage['denied']) {
    const day = new Date(now).toISOString().slice(0, 10)
    const reports = await this.pending()
    let row = reports.find(r => r.day === day)
    if (!row) {
      row = { day, owner, due: now + INTERVAL, dirty: false, calls: 0, mcp: 0, minute: 0, daily: 0, unauthorized: 0, paths: {}, games: {} }
      reports.push(row)
    }
    const first = !row.dirty
    row.dirty = true
    if (!owner) row.unauthorized++
    else if (denied === 'rate_limited') row.minute++
    else if (denied === 'daily_limit') row.daily++
    else if (label) {
      row.calls++
      if (label.mcp) row.mcp++
      row.paths[label.path] = (row.paths[label.path] ?? 0) + 1
      if (label.game) row.games[label.game] = (row.games[label.game] ?? 0) + 1
    }
    if (first) await this.state.storage.put('reports', reports)
    if (!this.checkpointAt) {
      const due = Math.min(now + CHECKPOINT, ...reports.filter(r => r.dirty).map(r => r.due))
      this.checkpointAt = due
      await this.state.storage.setAlarm(due)
    }
  }

  async fetch(request: Request): Promise<Response> {
    return this.state.blockConcurrencyWhile(async () => {
      const storage = this.state.storage
      const op = new URL(request.url).pathname
      if (op === '/erase') {
        this.current = this.reports = undefined
        this.reserved = this.checkpointAt = 0
        await storage.deleteAll()
        return Response.json({})
      }
      const now = Date.now()
      if (op === '/unauthorized') {
        await this.record(now, null)
        return new Response(null, { status: 204 })
      }
      const minute = Math.floor(now / 60000)
      const day = new Date(now).toISOString().slice(0, 10)
      const month = day.slice(0, 7)
      const prior = this.current ?? await storage.get<Counter>('usage')
      if (prior?.minute !== minute && this.reserved) {
        await storage.put('usage', prior)
        this.reserved = 0
      }
      const count = this.current = {
        minute, day, month, calls: prior?.minute === minute ? prior.calls : 0,
        today: prior?.day === day ? prior.today : 0, thisMonth: prior?.month === month ? prior.thisMonth : 0,
      }
      if (op === '/peek') return Response.json(count)
      if (op !== '/take') return new Response(null, { status: 404 })
      const { owner, label } = await request.json<{ owner: string; label: CallLabel }>()
      if (count.today >= DAILY || count.calls >= MINUTE) {
        const daily = count.today >= DAILY
        const window = daily ? 86400000 : 60000
        const denied = daily ? 'daily_limit' : 'rate_limited'
        await this.record(now, owner, label, denied)
        return Response.json({ ...count, denied, retryAfter: Math.ceil((window - now % window) / 1000) })
      }
      // A crash can lose unused slots in this small reservation, never issue extra calls.
      if (!this.reserved) {
        const size = Math.min(BLOCK, DAILY - count.today, MINUTE - count.calls)
        await storage.put('usage', { ...count, calls: count.calls + size, today: count.today + size, thisMonth: count.thisMonth + size })
        this.reserved = size
      }
      this.reserved--
      count.calls++
      count.today++
      count.thisMonth++
      await this.record(now, owner, label)
      return Response.json(count)
    })
  }

  async alarm() {
    await this.state.blockConcurrencyWhile(async () => {
      const now = Date.now()
      const storage = this.state.storage
      if (this.current && this.reserved) await storage.put('usage', this.current)
      this.reserved = this.checkpointAt = 0
      const reports = await this.pending()
      // Combine both sides of UTC midnight into one flush.
      const dirty = reports.filter(r => r.dirty)
      if (dirty.some(r => r.due <= now)) {
        try {
          await this.env.DB.batch(dirty.map(row => dailyWrite(this.env, row)))
          for (const row of dirty) row.dirty = false
        } catch {
          console.warn('Developer activity write deferred')
        }
        for (const row of dirty) row.due = Date.now() + INTERVAL
      }
      const day = new Date(now).toISOString().slice(0, 10)
      this.reports = reports.filter(r => r.dirty || r.day === day)
      if (this.reports.length === 0) {
        const last = this.current ?? await storage.get<Counter>('usage')
        if (!last || last.month !== day.slice(0, 7)) {
          this.current = undefined
          return storage.deleteAll()
        }
      }
      await storage.put('reports', this.reports)
      const nextMonth = new Date(day.slice(0, 7) + '-01T00:00:00Z')
      nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)
      await storage.setAlarm(Math.min(+nextMonth, ...this.reports.filter(r => r.dirty).map(r => r.due)))
    })
  }
}
