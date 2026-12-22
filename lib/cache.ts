import { hasDatabase, query } from './db'

const memory = new Map<string, { value: unknown; fetchedAt: string; expires: number }>()

/** Read-through cache with expiry. Never used for hotel or flight prices. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<{ value: T; fetchedAt: string }> {
  if (!hasDatabase()) {
    const m = memory.get(key)
    if (m && m.expires > Date.now()) return { value: m.value as T, fetchedAt: m.fetchedAt }
    const value = await load(), fetchedAt = new Date().toISOString()
    if (memory.size >= 500) memory.delete(memory.keys().next().value!)
    memory.set(key, { value, fetchedAt, expires: Date.now() + ttlSeconds * 1000 })
    return { value, fetchedAt }
  }
  const [hit] = await query('SELECT value, fetched_at FROM provider_cache WHERE key=$1 AND expires_at > now()', [key])
  if (hit) return { value: hit.value as T, fetchedAt: new Date(hit.fetched_at).toISOString() }
  const value = await load()
  const now = new Date()
  await query(
    `INSERT INTO provider_cache VALUES ($1,$2,$3,$4)
     ON CONFLICT (key) DO UPDATE SET value=$2, fetched_at=$3, expires_at=$4`,
    [key, JSON.stringify(value), now, new Date(+now + ttlSeconds * 1000)],
  )
  return { value, fetchedAt: now.toISOString() }
}
