import { cached } from '../cache'
import { getJson } from '../http'
import type { LatLng } from '../types'

const DAY = 86400
export type Article = { title: string; url: string; intro: string; sections: Record<string, string>; image?: string; coords?: LatLng; source: string; fetchedAt: string }
export type Photo = { url: string; page: string; artist: string; license: string; title: string }

const api = (site: string, p: Record<string, string>) =>
  getJson(`https://${site}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', ...p })}`, {}, site.includes('voyage') ? 'Wikivoyage' : 'Wikipedia')

export function parseSections(extract: string) {
  const [intro, ...rest] = extract.split(/\n(?===[^=])/)
  const sections: Record<string, string> = {}
  for (const s of rest) {
    const m = s.match(/^==\s*([^=]+?)\s*==\s*\n?([\s\S]*)$/)
    if (m) sections[m[1]] = m[2].replace(/={3,}\s*([^=]+?)\s*={3,}/g, '$1:').replace(/\n{2,}/g, '\n').trim()
  }
  return { intro: intro.trim(), sections }
}

async function article(site: string, source: string, title: string): Promise<Article | null> {
  const { value, fetchedAt } = await cached(`wiki:${site}:${title}`, 14 * DAY, async () => {
    const j = await api(site, {
      prop: 'extracts|pageimages|coordinates|info', titles: title.replaceAll('_', ' '), explaintext: '1',
      exsectionformat: 'wiki', piprop: 'thumbnail', pithumbsize: '1600', inprop: 'url',
    })
    const p = j.query?.pages?.[0]
    if (!p || p.missing) return null
    const c = p.coordinates?.[0]
    return { title: p.title, url: p.fullurl, ...parseSections(p.extract ?? ''), image: p.thumbnail?.source, coords: c && { lat: c.lat, lng: c.lon } }
  })
  return value && { ...value, source, fetchedAt }
}
export const wikipedia = (t: string) => article('en.wikipedia.org', 'Wikipedia (CC BY-SA)', t)
export const wikivoyage = (t: string) => article('en.wikivoyage.org', 'Wikivoyage (CC BY-SA)', t)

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

/** Real, licensed photographs of the place from its article, with their credits. */
export async function photos(title: string, n = 6): Promise<Photo[]> {
  const { value } = await cached(`photos3:${title}`, 14 * DAY, async () => {
    const list = await api('en.wikipedia.org', { titles: title.replaceAll('_', ' '), prop: 'images|pageimages', imlimit: 'max', piprop: 'name' })
    const page = list.query?.pages?.[0]
    const files = pickFiles(((page?.images ?? []) as any[]).map((x) => x.title), title, page?.pageimage).slice(0, 20)
    if (!files.length) return []
    const j = await api('en.wikipedia.org', { titles: files.join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiurlwidth: '960' })
    return ((j.query?.pages ?? []) as any[])
      .map((p) => ({ p, i: p.imageinfo?.[0], at: files.indexOf(p.title) }))
      .filter(({ i, at }) => i && i.mime === 'image/jpeg' && !isArtwork(i.extmetadata?.Categories?.value) && (at === 0 || (i.width >= 1000 && i.width > i.height * 0.7)))
      .sort((a, b) => a.at - b.at)
      .map(({ p, i }): Photo => ({
        url: i.thumburl ?? i.url, page: i.descriptionurl, title: p.title.replace(/^File:|\.\w+$/g, ''),
        artist: strip(i.extmetadata?.Artist?.value).slice(0, 80) || 'Unknown author', license: strip(i.extmetadata?.LicenseShortName?.value) || 'See file page',
      }))
  })
  return value.slice(0, n)
}
