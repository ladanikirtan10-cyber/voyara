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

/** Real, licensed photographs used in the article, with their credits. */
export async function photos(title: string, n = 6): Promise<Photo[]> {
  const { value } = await cached(`photos:${title}`, 14 * DAY, async () => {
    const j = await api('en.wikipedia.org', {
      generator: 'images', titles: title.replaceAll('_', ' '), gimlimit: '40',
      prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiurlwidth: '1280',
    })
    return ((j.query?.pages ?? []) as any[])
      .map((p) => ({ p, i: p.imageinfo?.[0] }))
      .filter(({ p, i }) => i && i.mime === 'image/jpeg' && i.width >= 1000 && i.width > i.height * 0.7 && !/map|plan|logo|diagram/i.test(p.title))
      .map(({ p, i }): Photo => ({
        url: i.thumburl ?? i.url, page: i.descriptionurl, title: p.title.replace(/^File:|\.\w+$/g, ''),
        artist: strip(i.extmetadata?.Artist?.value).slice(0, 80) || 'Unknown author', license: strip(i.extmetadata?.LicenseShortName?.value) || 'See file page',
      }))
  })
  return value.slice(0, n)
}
