import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from './client'
import type { Landmark } from './landmarks'
import type { City, Place } from './types'
import { type Article, findTitle, type Get, type Photo, QUERY, readAbout, readFor, readText, searchNear, type Site, SOURCE } from './wikiread'

// Our server keeps copies of articles, so it is asked first. Wikipedia limits busy shared addresses such as a host's;
// then this browser asks for itself, which Wikipedia allows any page to do (origin=*).

const direct: Get = async (site, p) => {
  const r = await fetch(`https://${site}/w/api.php?${new URLSearchParams({ ...QUERY, ...p, origin: '*' })}`, { signal: AbortSignal.timeout(15_000) }).catch(() => null)
  if (!r?.ok) throw new ApiError('Wikipedia is not answering right now. Try again in a minute.', 'provider_error')
  return r.json()
}
const REFUSED = ['rate_limited', 'provider_error', 'unreachable', 'internal']
const now = () => new Date().toISOString()

export type AboutPlace = { article: Article | null; photos: Photo[] }
export const hasArticle = (x?: Place) => !!x && ('slug' in x || !!x.item || !!x.wiki)

async function load(x: Place): Promise<AboutPlace> {
  const l = 'slug' in x ? (x as Landmark) : undefined
  const q = { lat: x.lat, lng: x.lng, item: x.item, title: x.wiki }
  try {
    return await api(l ? `/api/landmark/${l.slug}` : `/api/article?${new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (v == null ? [] : [[k, String(v)]])))}`)
  } catch (e) {
    if (!(e instanceof ApiError) || !REFUSED.includes(e.code)) throw e
    const title = await findTitle(direct, q), a = title ? await readAbout(direct, title) : null
    return a ? { article: { ...a.article, source: SOURCE['en.wikipedia.org'], fetchedAt: now() }, photos: a.photos ?? [] } : { article: null, photos: [] }
  }
}
export function useAbout(x?: Place) {
  const id = hasArticle(x) ? x!.id : null
  const [s, set] = useState<{ id?: string | null; data?: AboutPlace; error?: ApiError; loading: boolean }>({ loading: !!id })
  const [n, bump] = useState(0)
  useEffect(() => {
    if (!id) return set({ loading: false })
    let live = true
    set({ id, loading: true })
    load(x!).then((data) => live && set({ id, data, loading: false }), (error) => live && set({ id, error, loading: false }))
    return () => { live = false }
  }, [id, n]) // eslint-disable-line react-hooks/exhaustive-deps
  // Never show the previous place's article beside a new name.
  return { ...(s.id === id ? s : { loading: !!id }), reload: useCallback(() => bump((k) => k + 1), []) } as { data?: AboutPlace; error?: ApiError; loading: boolean; reload: () => void }
}

/** Fills in the destination guide's articles that the server could not get. */
export async function completeGuide(g: { wikipedia: Article | null; guide: Article | null; failed?: { site: Site; title?: string; city?: City }[] }) {
  const got = await Promise.all((g.failed ?? []).map(async (f) => {
    const read = async (t: string): Promise<Article | null> => { const a = await readText(direct, f.site, t); return a && { ...a, source: SOURCE[f.site], fetchedAt: now() } }
    const a = await (f.city ? readFor(read, () => searchNear(direct, f.site, f.city!), f.site, f.city) : read(f.title!)).catch(() => null)
    return { site: f.site, a }
  }))
  const of = (s: Site) => got.find((x) => x.site === s)?.a ?? null
  return { wikipedia: g.wikipedia ?? of('en.wikipedia.org'), guide: g.guide ?? of('en.wikivoyage.org') }
}
