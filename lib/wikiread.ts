import { haversineKm, norm } from './pure'
import type { City, LatLng } from './types'

// Reads Wikipedia and Wikivoyage. Nothing here belongs to the server: when Wikipedia limits our shared address, the
// traveller's own browser runs the same code (see lib/about.ts), so an article does not depend on one server being welcome.

export type Site = 'en.wikipedia.org' | 'en.wikivoyage.org'
export type Get = (site: Site, params: Record<string, string>) => Promise<any>
export type Text = { title: string; url: string; intro: string; sections: Record<string, string>; image?: string; coords?: LatLng }
export type Article = Text & { source: string; fetchedAt: string }
export type Photo = { url: string; page: string; artist: string; license: string; title: string }
export type About = { article: Text; photos: Photo[] | null } // null: the photographs could not be read, which is not the same as none
/** What we know of a place on the map that can lead to its article. `item` is its Wikidata id, `title` its English article. */
export type Lead = LatLng & { item?: string; title?: string }
export const SOURCE: Record<Site, string> = { 'en.wikipedia.org': 'Wikipedia (CC BY-SA)', 'en.wikivoyage.org': 'Wikivoyage (CC BY-SA)' }
export const QUERY = { action: 'query', format: 'json', formatversion: '2', redirects: '1' }

export function parseSections(extract: string) {
  const [intro, ...rest] = extract.split(/\n(?===[^=])/)
  const sections: Record<string, string> = {}
  for (const s of rest) {
    const m = s.match(/^==\s*([^=]+?)\s*==\s*\n?([\s\S]*)$/)
    if (m) sections[m[1]] = m[2].replace(/={3,}\s*([^=]+?)\s*={3,}/g, '$1:').replace(/\n{2,}/g, '\n').trim()
  }
  return { intro: intro.trim(), sections }
}

const TEXT = { prop: 'extracts|pageimages|coordinates|info', explaintext: '1', exsectionformat: 'wiki', piprop: 'thumbnail|name', pithumbsize: '1600', inprop: 'url' }
const toText = (p: any): Text => { const c = p.coordinates?.[0]; return { title: p.title, url: p.fullurl, ...parseSections(p.extract ?? ''), image: p.thumbnail?.source, coords: c && { lat: c.lat, lng: c.lon } } }

export async function readText(get: Get, site: Site, title: string): Promise<Text | null> {
  const p = (await get(site, { ...TEXT, titles: title.replaceAll('_', ' ') })).query?.pages?.[0]
  return !p || p.missing ? null : toText(p)
}

const strip = (h = '') => h.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()

const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_-]/g, ' ')
const COMMON = new Set(['tower', 'temple', 'bridge', 'palace', 'church', 'mount', 'national', 'park', 'great', 'city', 'mosque', 'fort', 'falls', 'beach', 'island', 'lake', 'garden', 'gardens', 'museum', 'house', 'square', 'valley', 'bay', 'the', 'and', 'old', 'saint', 'cathedral', 'basilica', 'castle'])
const NOT_IT = /\b(maps?|plans?|logo|diagram|replicas?|las vegas|lego|model|stamp|poster|painting|portrait|engraving|drawing|sketch|banknote|coat of arms|flag)\b/

/** An article also pictures other things (replicas, rivals, people). Keep its lead photo and files named after the place. */
export function pickFiles(files: string[], place: string, lead?: string) {
  const words = plain(place).replace(/\(.*?\)|,.*/g, ' ').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2)
  const own = words.filter((w) => !COMMON.has(w))
  const about = files.filter((f) => {
    const t = plain(f.replace(/^File:/, ''))
    return /\.jpe?g$/.test(t) && !NOT_IT.test(t) && (own.length ? own.some((w) => t.includes(w)) : words.length > 0 && words.every((w) => t.includes(w)))
  })
  const first = lead && files.find((f) => plain(f) === plain(`File:${lead}`))
  return [...new Set([...(first ? [first] : []), ...about])]
}

/** Commons files paintings, prints and models under categories that say so. */
export const isArtwork = (categories = '') => /painting|drawing|engraving|etching|lithograph|watercolou?r|lego|scale model|miniature|PD-Art/i.test(categories)

/** An article together with real, licensed photographs of its subject, in two requests. */
export async function readAbout(get: Get, title: string): Promise<About | null> {
  const site = 'en.wikipedia.org', p = (await get(site, { ...TEXT, prop: `${TEXT.prop}|images`, imlimit: 'max', titles: title.replaceAll('_', ' ') })).query?.pages?.[0]
  if (!p || p.missing) return null
  const files = pickFiles(((p.images ?? []) as any[]).map((x) => x.title), title, p.pageimage).slice(0, 20)
  // Missing photos should not take the article away with them.
  const j = files.length ? await get(site, { titles: files.join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiurlwidth: '960' }).catch(() => null) : null
  const photos = files.length && !j ? null : ((j?.query?.pages ?? []) as any[])
    .map((f) => ({ f, i: f.imageinfo?.[0], at: files.indexOf(f.title) }))
    .filter(({ i, at }) => i && i.mime === 'image/jpeg' && !isArtwork(i.extmetadata?.Categories?.value) && (at === 0 || (i.width >= 1000 && i.width > i.height * 0.7)))
    .sort((a, b) => a.at - b.at).slice(0, 6)
    .map(({ f, i }): Photo => ({
      url: i.thumburl ?? i.url, page: i.descriptionurl, title: f.title.replace(/^File:|\.\w+$/g, ''),
      artist: strip(i.extmetadata?.Artist?.value).slice(0, 80) || 'Unknown author', license: strip(i.extmetadata?.LicenseShortName?.value) || 'See file page',
    }))
  return { article: toText(p), photos }
}

/** The English article about exactly this place. Names repeat, so without a stated title only a matching Wikidata id counts. */
export async function findTitle(get: Get, q: Lead): Promise<string | null> {
  if (q.title) return q.title
  if (!q.item) return null
  const j = await get('en.wikipedia.org', { generator: 'geosearch', ggscoord: `${q.lat}|${q.lng}`, ggsradius: '3000', ggslimit: '50', prop: 'pageprops', ppprop: 'wikibase_item' })
  return ((j.query?.pages ?? []) as any[]).find((p) => p.pageprops?.wikibase_item === q.item)?.title ?? null
}

/** The article about this very town or region. A title only counts when its coordinates agree. */
export async function readFor(read: (title: string) => Promise<Article | null>, search: () => Promise<string | null>, site: Site, c: City): Promise<Article | null> {
  const near = (a: Article | null) => a?.coords && haversineKm(a.coords, c) <= Math.max(30, (c.km ?? 0) * 2)
  for (const t of [c.guide && site === 'en.wikivoyage.org' ? c.guide : c.name, ...(c.region ? [`${c.name}, ${c.region}`] : [])]) { const a = await read(t); if (near(a)) return a }
  const t = await search()
  return t ? read(t) : null
}
export async function searchNear(get: Get, site: Site, c: City): Promise<string | null> {
  const j = await get(site, { list: 'geosearch', gscoord: `${c.lat}|${c.lng}`, gsradius: '10000', gslimit: '100' })
  return ((j.query?.geosearch ?? []) as any[]).map((p) => p.title as string).find((t) => norm(t) === norm(c.name) || norm(t).startsWith(`${norm(c.name)},`) || norm(t).startsWith(`${norm(c.name)} (`)) ?? null
}
