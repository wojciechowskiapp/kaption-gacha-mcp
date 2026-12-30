// What the hosted server takes from the rest of the Kaption website. Only the shapes are here: the website is not open source.
import type { Context, MiddlewareHandler } from 'hono'

export type Env = { DB: D1Database; OAUTH_KV: KVNamespace; DEVELOPER_QUOTA?: DurableObjectNamespace }

/** Rows of one feed of one game, as the JSON API returns them. The website writes them when it is built. */
export declare function readRows(env: Env, game: string, feed: string): Promise<(Record<string, unknown> & { source: string })[]>
export declare const games: { id: string; hub: string; name: string }[]
export declare function publicCodes(env: Env, game: string): Promise<{
  active: { code: string; source: string; expiresAt: string | null; rewards: { name: string; count: number | null }[] }[]
}>

/** The signed-in player of a request that came from kaption.one, else the refusal to send. */
export declare function webPlayer(c: Context): Promise<Response | { user: { id: string } }>
export declare function getSessionToken(c: Context): string | undefined
export declare function verifySessionJwt(env: Env, token: string): Promise<{ sub: string } | null>
/** SQL over `users u`: the account may use the API. */
export declare const eligible: string

export declare function rateLimit(name: string, prefix?: string): MiddlewareHandler
export declare const noStore: MiddlewareHandler
export declare function sha256Hex(text: string): Promise<string>
export declare function bytesToHex(bytes: Uint8Array): string
/** An error that is safe to log: the message and the kind, no request and no person. */
export declare function playerError(message: string, error: unknown): Error
