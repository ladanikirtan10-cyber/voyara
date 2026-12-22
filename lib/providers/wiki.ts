import { cached } from '../cache'
import { getJson } from '../http'
import type { City } from '../types'
import { type Article, findTitle, type Get, type Lead, type Photo, QUERY, readAbout, readFor, readText, searchNear, type Site, SOURCE } from '../wikiread'

export { isArtwork, parseSections, pickFiles } from '../wikiread'
export type { Article, Photo } from '../wikiread'

// Articles change slowly, so when Wikipedia refuses us an older copy is better than none; it keeps its own date.
const DAY = 86400, OLD = { stale: 365 * DAY }
const get: Get = (site, p) => getJson(`https://${site}/w/api.php?${new URLSearchParams({ ...QUERY, ...p })}`, {}, site.includes('voyage') ? 'Wikivoyage' : 'Wikipedia')

async function article(site: Site, title: string): Promise<Article | null> {
  const { value, fetchedAt } = await cached(`wiki:${site}:${title}`, 30 * DAY, () => readText(get, site, title), OLD)
  return value && { ...value, source: SOURCE[site], fetchedAt }
}
export const wikipedia = (t: string) => article('en.wikipedia.org', t)
export const wikivoyage = (t: string) => article('en.wikivoyage.org', t)

export async function articleFor(which: 'wikipedia' | 'wikivoyage', c: City): Promise<Article | null> {
  const site: Site = `en.${which}.org`
  return readFor((t) => article(site, t), async () => (await cached(`wikigeo:${site}:${c.id}`, 30 * DAY, () => searchNear(get, site, c), OLD)).value, site, c)
}

/** Article and photographs for a landmark or for any place on the map that names its Wikidata item. */
export async function about(q: Lead): Promise<{ article: Article; photos: Photo[] } | null> {
  const title = q.title ?? (q.item ? (await cached(`wikiitem:${q.item}`, 60 * DAY, () => findTitle(get, q), OLD)).value : null)
  if (!title) return null
  const { value, fetchedAt } = await cached(`about:${title}`, 30 * DAY, () => readAbout(get, title), { ...OLD, ttlFor: (a) => (a?.photos === null ? 600 : 30 * DAY) })
  return value && { article: { ...value.article, source: SOURCE['en.wikipedia.org'], fetchedAt }, photos: value.photos ?? [] }
}
