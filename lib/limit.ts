import { createHash } from 'node:crypto'
import { hasDatabase, query } from './db'
import { AppError } from './errors'

// Counts requests in the database, because a serverless host runs many copies of this code that share no memory.

const memory = new Map<string, { n: number; until: number }>()
const digest = (s: string) => createHash('sha256').update(`${new Date().toISOString().slice(0, 10)}|${s}`).digest('hex').slice(0, 32)

/** The caller's address as the host's own proxy reports it. It is only ever stored as a digest that changes daily. */
export const caller = (req: Request) => req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local'

/** Counts one use of `what` by `who` and refuses once `max` is passed within `seconds`. */
export async function limit(what: string, who: string, max: number, seconds: number) {
  const key = `${what}:${digest(who)}`
  let n: number, left: number
  if (hasDatabase()) {
    const [r] = await query(`INSERT INTO rate_limits AS l (key, n, until) VALUES ($1, 1, now() + $2 * interval '1 second')
      ON CONFLICT (key) DO UPDATE SET n = CASE WHEN l.until < now() THEN 1 ELSE l.n + 1 END, until = CASE WHEN l.until < now() THEN now() + $2 * interval '1 second' ELSE l.until END
      RETURNING n, extract(epoch FROM until - now())::float8 AS left`, [key, seconds])
    n = r.n; left = r.left
    if (Math.random() < 0.01) await query('DELETE FROM rate_limits WHERE until < now()')
  } else {
    const now = Date.now(), m = memory.get(key), cur = m && m.until > now ? { n: m.n + 1, until: m.until } : { n: 1, until: now + seconds * 1000 }
    if (memory.size > 5000) memory.clear()
    memory.set(key, cur); n = cur.n; left = (cur.until - now) / 1000
  }
  if (n > max) throw new AppError('rate_limited', `Too many tries. Wait ${left < 90 ? 'a minute' : `${Math.ceil(left / 60)} minutes`} and try again.`, 429)
}
export const clearLimit = (what: string, who: string) => (hasDatabase() ? query('DELETE FROM rate_limits WHERE key=$1', [`${what}:${digest(who)}`]) : (memory.delete(`${what}:${digest(who)}`), Promise.resolve()))
