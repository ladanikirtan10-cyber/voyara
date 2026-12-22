import { cached } from '../cache'
import { AppError } from '../errors'
import { getJson } from '../http'
import type { City, LatLng } from '../types'
import { country, exactCity, haversineKm, nearestCity, norm } from '../geo'

// Three free worldwide gazetteers. Each result is a real, located place with an id that can be looked up again:
//   GeoNames (through Open-Meteo)   id as is
//   OpenStreetMap (Nominatim)       -(osm id * 4 + 1 node | 2 way | 3 relation)
//   Wikivoyage                      -(page id * 4), for travel regions no map outlines, such as Cappadocia
export type Found = City & { fame: number } // fame: 0..1, comparable between sources

const DAY = 86400
/** Prominence from population, scaled to match OpenStreetMap's own importance figure. */
export const popFame = (n: number) => (n > 1 ? Math.min(0.85, 0.12 * Math.log10(n)) : 0.1)

const GEO: [RegExp, string, number][] = [
  [/^PPLX$/, 'district', 3], [/^PPL/, 'town', 5], [/^ADM1/, 'region', 120], [/^ADM[2-4]/, 'district', 25], [/^RGN/, 'region', 150], [/^(ISLS|ATOL)$/, 'islands', 40], [/^ISL/, 'island', 15],
  [/^(MT|PK|VLC|HLL)$/, 'mountain', 12], [/^MTS$/, 'mountains', 60], [/^BCH/, 'beach', 3], [/^(PRK|RES[NWV]?)$/, 'park', 25], [/^LKS?$/, 'lake', 10], [/^(BAY|GULF|FJD|COVE|LGN)$/, 'bay', 15],
  [/^(VAL|CNYN)$/, 'valley', 20], [/^DSRT/, 'desert', 100], [/^(CAPE|PEN)$/, 'cape', 15], [/^GLCR/, 'glacier', 10], [/^FLLS/, 'waterfall', 3], [/^(RUIN|ANS|CSTL|MNMT)$/, 'historic site', 3], [/^OAS/, 'oasis', 8],
]
export function fromGeoNames(r: any): Found | undefined {
  const g = GEO.find(([re]) => re.test(r.feature_code ?? ''))
  if (!g || !country(r.country_code ?? '')) return
  const pop = r.population ?? 0, kind = g[1] === 'town' ? (pop >= 1e5 ? 'city' : pop >= 5000 ? 'town' : 'village') : g[1]
  return { id: r.id, name: r.name, country: r.country_code, population: pop, lat: r.latitude, lng: r.longitude, kind, region: r.admin1 && r.admin1 !== r.name ? r.admin1 : undefined, km: kind === 'city' ? 10 : kind === 'village' ? 3 : g[2], fame: popFame(pop) }
}
export const geonames = async (name: string): Promise<Found[]> => (await cached(`gn:${norm(name)}`, 30 * DAY, async () =>
  (((await getJson(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: '20', language: 'en' })}`, {}, 'Open-Meteo place search')).results ?? []) as any[]).flatMap((r) => fromGeoNames(r) ?? []))).value

// Nominatim allows one request a second and no autocomplete, so it only answers searches people submit.
let turn: Promise<unknown> = Promise.resolve()
const nominatim = (path: string) => {
  const mine = turn.then(() => getJson(`https://nominatim.openstreetmap.org/${path}`, {}, 'OpenStreetMap Nominatim'))
  turn = mine.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1100)))
  return mine
}
const ADDRESS = '&format=jsonv2&accept-language=en&addressdetails=1&extratags=1'
const TYPE: Record<string, number> = { node: 1, way: 2, relation: 3 }
const NOT_A_PLACE = /^(highway|shop|office|railway|craft|emergency|power|building|club|healthcare)$/
export function fromOsm(p: any): (Found & { isCountry?: boolean }) | undefined {
  const lat = +p.lat, lng = +p.lon, name = p.name || p.display_name?.split(',')[0]
  if (!name || !Number.isFinite(lat) || !TYPE[p.osm_type] || NOT_A_PLACE.test(p.category)) return
  const a = p.address ?? {}, code = (a.country_code ?? '').toUpperCase(), at = { lat, lng }
  // Seas and Antarctica belong to no country in the data; the nearest one gives currency and language.
  const cc = country(code) ? code : lat < -60 ? 'AQ' : nearestCity(at)?.city.country
  if (!cc) return
  const [s, n, w, e] = (p.boundingbox ?? []).map(Number)
  const km = Number.isFinite(e) && Math.abs(e - w) < 180 ? haversineKm({ lat: s, lng: w }, { lat: n, lng: e }) / 2 : 5
  const kind = String(p.addresstype ?? p.type ?? 'place').replaceAll('_', ' ')
  const region = a.state ?? a.region ?? a.province ?? a.county
  const minor = /suburb|quarter|neighbourhood|city district|locality|residential|isolated/.test(kind)
  return { id: -(p.osm_id * 4 + TYPE[p.osm_type]), name, country: cc, population: Number(p.extratags?.population) || 0, lat, lng, kind: kind === 'state' || kind === 'province' ? 'region' : kind, region: region !== name ? region : undefined, km: Math.max(2, Math.round(km)), fame: Math.max(0.05, (p.importance ?? 0.1) - (minor ? 0.15 : 0)), isCountry: kind === 'country' || undefined }
}
export const osmPlaces = async (q: string) => (await cached(`nom:${norm(q)}`, 30 * DAY, async () => ((await nominatim(`search?q=${encodeURIComponent(q)}&limit=10${ADDRESS}`)) as any[]).flatMap((p) => fromOsm(p) ?? []))).value
export const osmAt = async (at: LatLng) => (await cached(`rev:${at.lat.toFixed(3)},${at.lng.toFixed(3)}`, 30 * DAY, async () => { const p = await nominatim(`reverse?lat=${at.lat}&lon=${at.lng}&zoom=14${ADDRESS}`); return p?.error ? null : fromOsm(p) ?? null })).value

// ---- Wikivoyage: travel regions, and the towns travellers use inside them.
const voyage = (p: Record<string, string>) => getJson(`https://en.wikivoyage.org/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...p })}`, {}, 'Wikivoyage')
const STATUS = ['Stub', 'Outline', 'Usable', 'Guide', 'Star'], KINDS = ['city', 'region', 'park', 'district']
const DETAIL = { action: 'query', prop: 'coordinates|info|templates', colimit: 'max', tllimit: 'max', tltemplates: KINDS.flatMap((k) => STATUS.map((x) => `Template:${x}${k}`)).join('|') }
export function fromVoyage(p: any): Found | undefined {
  const c = p.coordinates?.[0], type = (p.templates ?? []).map((t: any) => t.title.match(/(city|region|park|district)$/)?.[1]).find(Boolean)
  if (!c || !type || type === 'district') return // topics, itineraries and districts of a city are not places to stay
  const at = { lat: c.lat, lng: c.lon }, [, name, inside] = p.title.match(/^(.+?)(?: \((.+)\))?$/)!
  const near = nearestCity(at)
  if (!near) return
  // How much the guide has to say is a steady measure of how much there is to visit: 2 kB for a village, 100 kB for a capital.
  const size = Math.max(1, (p.length ?? 1000) / 1000)
  return { id: -(p.pageid * 4), name, country: near.city.country, population: 0, ...at, kind: type === 'city' ? 'town' : type === 'park' ? 'park' : 'region', region: inside, km: type === 'region' ? 120 : type === 'park' ? 25 : 5, guide: p.title, fame: Math.min(0.8, 0.2 + 0.3 * Math.log10(size)) }
}
export const guidePlaces = async (name: string) => (await cached(`wvs2:${norm(name)}`, 30 * DAY, async () => (((await voyage({ ...DETAIL, generator: 'prefixsearch', gpssearch: name, gpslimit: '8', gpsnamespace: '0' })).query?.pages ?? []) as any[]).flatMap((p) => fromVoyage(p) ?? []))).value

const BASES = /^(cities|towns?|villages|settlements|islands|communities)\b|\b(cities|towns|villages)$/i
/** Article titles listed as places to stay: the first link on each bullet of the towns section. */
// Wikipedia stands in for the travel guide on regions when Wikivoyage is busy. Its ids sit above every OpenStreetMap id.
const WP = 4e15, REGION = /\b(region|peninsula|archipelago|island group|islands|mountain range|valley|coast|desert|plateau|massif)\b/i
const wiki = (p: Record<string, string>) => getJson(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', prop: 'coordinates|description|info', coprop: 'dim', redirects: '1', format: 'json', formatversion: '2', ...p })}`, {}, 'Wikipedia')
export function fromWikipedia(p: any): Found | undefined {
  const c = p?.coordinates?.[0]
  if (!c || !REGION.test(p.description ?? '')) return
  const at = { lat: c.lat, lng: c.lon }, near = nearestCity(at)
  if (!near) return
  return { id: -(WP + p.pageid * 4), name: p.title.replace(/ \(.+\)$/, ''), country: near.city.country, population: 0, ...at, kind: 'region', km: Math.min(400, Math.max(60, Number(c.dim) > 20_000 ? c.dim / 2000 : 150)), fame: Math.min(0.75, 0.2 + 0.25 * Math.log10(Math.max(1, (p.length ?? 1000) / 1000))) }
}
export const wikiRegion = async (name: string) => (await cached(`wpr:${norm(name)}`, 30 * DAY, async () => (((await wiki({ titles: name })).query?.pages ?? []) as any[]).flatMap((p) => fromWikipedia(p) ?? []))).value

export function guideLinks(wikitext: string) {
  const parts = [...wikitext.matchAll(/^==\s*([^=\n]+?)\s*==\s*\n([\s\S]*?)(?=^==[^=]|(?![\s\S]))/gm)]
  const from = (re: RegExp) => parts.filter((m) => re.test(m[1])).flatMap((m) => m[2].split('\n').filter((l) => /^\*/.test(l)).flatMap((l) => l.match(/\[\[([^\]|#:]+)/)?.[1].trim() ?? []))
  const towns = from(BASES)
  return [...new Set(towns.length > 1 ? towns : [...towns, ...from(/^other destinations$/i)])].slice(0, 50)
}
/** Towns the travel guide lists for a region or country. `at` rejects a different place with the same title. */
export async function guideTowns(title: string, at?: LatLng & { km?: number }): Promise<Found[]> {
  const list = (await cached(`wvt2:${title}`, 30 * DAY, async () => {
    const page = await voyage({ action: 'parse', page: title, prop: 'wikitext' }).catch((e) => { if (e instanceof AppError) throw e; return null })
    const links = guideLinks(page?.parse?.wikitext ?? '')
    if (!links.length) return []
    return (((await voyage({ ...DETAIL, titles: links.join('|') })).query?.pages ?? []) as any[]).flatMap((p) => fromVoyage(p) ?? [])
  })).value
  return list.filter((p) => p.kind === 'town' && (!at || haversineKm(p, at) < Math.max(150, (at.km ?? 0) * 2.5)))
    // The built-in gazetteer knows the same town with its population.
    .map((p) => { const c = exactCity(p.name, p.country); return c && haversineKm(c, p) < 25 ? { ...c, fame: p.fame } : p })
}

/** Looks an id up at its source again. */
export async function byId(id: number): Promise<City> {
  let hit: Found | undefined
  if (id > 0) hit = fromGeoNames(await getJson(`https://geocoding-api.open-meteo.com/v1/get?id=${id}`, {}, 'Open-Meteo place search'))
  else if (id <= -WP) hit = (((await wiki({ pageids: String((-id - WP) / 4) })).query?.pages ?? []) as any[]).map(fromWikipedia)[0]
  else if (-id % 4 === 0) hit = (((await voyage({ ...DETAIL, pageids: String(-id / 4) })).query?.pages ?? []) as any[]).map(fromVoyage)[0]
  else hit = (((await nominatim(`lookup?osm_ids=${' NWR'[-id % 4]}${Math.floor(-id / 4)}${ADDRESS}`)) ?? []) as any[]).map(fromOsm)[0]
  if (!hit) throw new AppError('not_found', 'That place could not be found.', 404)
  const { fame: _, ...c } = hit
  return c
}
