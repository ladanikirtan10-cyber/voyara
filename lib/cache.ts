import { hasDatabase, query } from './db'

const memory = new Map<string, { value: unknown; fetchedAt: string; expires: number }>()

/** Read-through cache with expiry. Never used for hotel or flight prices.
 * `stale`: seconds past expiry during which an old copy, with its own date, may stand in when the source does not answer. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>, opts: { stale?: number; ttlFor?: (value: T) => number } = {}): Promise<{ value: T; fetchedAt: string }> {
  const lasting = hasDatabase(), old = lasting ? await fromDatabase(key, opts.stale ?? 0) : memory.get(key)
  if (old && old.expires > Date.now()) return { value: old.value as T, fetchedAt: old.fetchedAt }
  let value: T
  try { value = await load() } catch (e) {
    if (old && opts.stale && old.expires + opts.stale * 1000 > Date.now()) return { value: old.value as T, fetchedAt: old.fetchedAt }
    throw e
  }
  const now = new Date(), fetchedAt = now.toISOString(), expires = +now + (opts.ttlFor?.(value) ?? ttlSeconds) * 1000
  if (lasting) await query(
    `INSERT INTO provider_cache VALUES ($1,$2,$3,$4)
     ON CONFLICT (key) DO UPDATE SET value=$2, fetched_at=$3, expires_at=$4`,
    [key, JSON.stringify(value), now, new Date(expires)],
  )
  else {
    if (memory.size >= 500) memory.delete(memory.keys().next().value!)
    memory.set(key, { value, fetchedAt, expires })
  }
  return { value, fetchedAt }
}

async function fromDatabase(key: string, stale: number) {
  const [hit] = await query("SELECT value, fetched_at, expires_at FROM provider_cache WHERE key=$1 AND expires_at > now() - $2 * interval '1 second'", [key, stale])
  return hit && { value: hit.value as unknown, fetchedAt: new Date(hit.fetched_at).toISOString(), expires: +new Date(hit.expires_at) }
}
