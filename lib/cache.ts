import { query } from './db'

/** Read-through cache with expiry. Never used for hotel or flight prices. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<{ value: T; fetchedAt: string }> {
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
