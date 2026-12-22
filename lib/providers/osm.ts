import { cached } from '../cache'
import { AppError } from '../errors'
import { getJson } from '../http'
import { haversineKm } from '../geo'
import type { LatLng, Place, Stays } from '../types'
import { type ThemeId, THEMES } from '../themes'
import type { Signals } from '../environments'

// Free public servers with the same data, each asked only when the one before it fails. The main one often drops a
// single connection when busy, so it gets one more try at the end.
const MAIN = 'https://overpass-api.de/api/interpreter'
const SERVERS = () => (process.env.OVERPASS_URL ? [process.env.OVERPASS_URL] : [MAIN, 'https://overpass.private.coffee/api/interpreter', MAIN])
async function overpass(q: string) {
  let last: unknown
  for (const url of SERVERS()) try {
    const j = await getJson(url, { method: 'POST', body: new URLSearchParams({ data: q }) }, 'OpenStreetMap Overpass')
    // Overpass can time out part-way and still answer 200; an incomplete list must not be cached as the truth.
    if (/error/i.test(j.remark ?? '')) throw new AppError('provider_error', 'OpenStreetMap could not finish this search. Try again in a minute.', 502)
    return j
  } catch (e) { last = e }
  throw last
}

const CATEGORY: [RegExp, string, number][] = [
  [/museum|gallery/, 'museum', 120], [/zoo|theme_park|aquarium/, 'family', 210], [/viewpoint/, 'scenic', 45],
  [/castle|ruins|archaeological_site|fort/, 'history', 75], [/monument|memorial/, 'history', 30], [/attraction/, 'sightseeing', 75],
  [/place_of_worship/, 'religious', 45], [/national_park|nature_reserve/, 'scenic', 180], [/beach|waterfall|hot_spring|geyser|cave_entrance|arch|garden|park|lighthouse/, 'scenic', 75],
]
const STAY: [RegExp, Stays][] = [[/resort/, 'resort'], [/hostel/, 'hostel'], [/guest_house|bed_and_breakfast/, 'guesthouse'], [/apartment/, 'apartment'], [/chalet|villa/, 'villa'], [/camp|hut/, 'camp'], [/hotel|motel/, 'hotel']]
const yes = (v?: string) => !!v && !/^(no|none)$/.test(v)
/** Only what the map states; a missing entry means nobody recorded it, not that the hotel lacks it. */
export const amenitiesOf = (t: Record<string, string>) => ([
  ['Wi-Fi', yes(t.internet_access)], ['Pool', yes(t.swimming_pool) || t.leisure === 'swimming_pool'], ['Restaurant', yes(t.restaurant) || t.amenity === 'restaurant'], ['Breakfast', yes(t.breakfast)],
  ['Air conditioning', yes(t.air_conditioning)], ['Parking', yes(t.parking)], ['Step-free', t.wheelchair === 'yes'], ['Pets welcome', yes(t.pets) || yes(t.dog)],
] as [string, boolean][]).filter((x) => x[1]).map((x) => x[0])

const fameOf = (t: Record<string, string>) => Object.keys(t).filter((k) => /^name:[a-z]{2,3}(-|$)/.test(k)).length
/** Somewhere a visitor cannot walk into: private ground, ministries and courts. */
const closed = (t: Record<string, string>) => /^(private|no|permit|military)$/.test(t.access ?? '') || t.office === 'government' || t.amenity === 'courthouse' || !!t.military

export function toPlace(e: any, kind: Place['kind']): Place | null {
  const t = e.tags ?? {}
  const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon
  const name = t['name:en'] || t.name
  if (!name || lat == null) return null
  const tag = `${t.tourism ?? ''} ${t.historic ?? ''} ${t.amenity ?? ''} ${t.boundary ?? ''} ${t.leisure ?? ''} ${t.natural ?? ''} ${t.waterway ?? ''} ${t.man_made ?? ''}`
  const [, category, visit] = CATEGORY.find(([re]) => re.test(tag)) ?? [null, 'sightseeing', 60]
  return {
    id: `osm:${e.type}/${e.id}`, name, kind, lat, lng, source: 'OpenStreetMap (ODbL)',
    category: kind === 'sight' ? category : undefined, visitMinutes: kind === 'sight' ? visit : undefined,
    openingHours: t.opening_hours, fee: t.charge || (t.fee === 'no' ? 'Free' : t.fee === 'yes' ? 'Paid (amount not published)' : undefined),
    item: /^Q\d{1,12}$/.test(t.wikidata ?? '') ? t.wikidata : undefined, wiki: t['wikipedia:en'] || (/^en:/.test(t.wikipedia ?? '') ? t.wikipedia.slice(3) : undefined), fame: kind === 'sight' ? fameOf(t) || undefined : undefined,
    website: t.website || t['contact:website'], cuisine: t.cuisine?.replaceAll(';', ', ').replaceAll('_', ' '),
    diet: Object.keys(t).filter((k) => k.startsWith('diet:') && /yes|only/.test(t[k])).map((k) => k.slice(5)).join(',') || undefined,
    stars: Number.parseInt(t.stars) || undefined,
    stay: kind === 'hotel' ? STAY.find(([re]) => re.test(`${t.tourism ?? ''} ${t.leisure ?? ''} ${t.building ?? ''}`))?.[1] ?? 'hotel' : undefined, amenities: kind === 'hotel' ? amenitiesOf(t) : undefined,
    address: [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', ') || undefined,
  }
}

const STAYS = ['hotel', 'motel', 'hostel', 'guest_house', 'apartment', 'chalet', 'resort', 'alpine_hut']
const FILTERS: Record<Place['kind'], (a: string) => string> = {
  sight: (a) => `nwr["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]["wikidata"]${a};nwr["historic"~"^(castle|ruins|archaeological_site|monument|fort)$"]["wikidata"]${a};`,
  restaurant: (a) => `nwr["amenity"="restaurant"]["name"]${a};`,
  hotel: (a) => `nwr["tourism"~"^(${STAYS.join('|')})$"]["name"]${a};nwr["leisure"="resort"]["name"]${a};`,
}

const SQL: Record<Place['kind'], string> = {
  sight: `(tags->>'tourism' IN ('attraction','museum','gallery','viewpoint','zoo','theme_park','aquarium') OR tags->>'historic' IN ('castle','ruins','archaeological_site','monument','fort')) AND tags ? 'wikidata'`,
  restaurant: `tags->>'amenity'='restaurant'`,
  hotel: `(tags->>'tourism' IN (${STAYS.map((x) => `'${x}'`).join(',')}) OR tags->>'leisure'='resort')`,
}
const OSM_TYPE: Record<string, string> = { N: 'node', W: 'way', R: 'relation' }

const themeSql = (t: ThemeId) => `(${THEMES[t].tags.map(([k, vs]) => `tags->>'${k}' IN (${vs.map((x) => `'${x}'`).join(',')})`).join(' OR ')})${THEMES[t].wikidata ? " AND tags ? 'wikidata'" : ''}`
const themeFilter = (t: ThemeId, a: string) => THEMES[t].tags.map(([k, vs]) => `nwr["${k}"~"^(${vs.join('|')})$"]["name"]${THEMES[t].wikidata ? '["wikidata"]' : ''}${a};`).join('')

export const boxAround = (at: LatLng, metres: number) => {
  const dLat = metres / 111_320, dLng = Math.min(180, dLat / Math.max(0.01, Math.cos((at.lat * Math.PI) / 180)))
  return [Math.max(-180, at.lng - dLng), Math.max(-90, at.lat - dLat), Math.min(180, at.lng + dLng), Math.min(90, at.lat + dLat)].map((n) => n.toFixed(5)).join(',')
}
async function sql(text: string, ms = 15_000) {
  const j = await getJson('https://postpass.geofabrik.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ 'options[geojson]': 'false', data: text }), signal: AbortSignal.timeout(ms) }, 'OpenStreetMap Postpass')
  if (!Array.isArray(j.result)) throw new AppError('provider_error', 'OpenStreetMap Postpass sent an unreadable reply.', 502)
  return j.result as any[]
}

/** The same OpenStreetMap data from Geofabrik's Postpass service, in Overpass's element shape. */
async function postpass(at: LatLng, kind: Place['kind'] | ThemeId, radius: number) {
  const theme = THEMES[kind as ThemeId]
  const order = theme?.order === 'ele' ? `CASE WHEN tags->>'ele' ~ '^[0-9]{1,4}([.][0-9]+)?$' THEN (tags->>'ele')::numeric ELSE 0 END DESC` : kind === 'sight' || theme?.wikidata || theme?.rich ? "(SELECT count(*) + 3 * count(*) FILTER (WHERE k LIKE 'name:%') FROM jsonb_object_keys(tags) k) DESC" : `geom <-> ST_SetSRID(ST_MakePoint(${at.lng.toFixed(5)},${at.lat.toFixed(5)}),4326)`
  const rows = await sql(`SELECT osm_type, osm_id, tags, ST_X(ST_Centroid(geom)) AS lon, ST_Y(ST_Centroid(geom)) AS lat FROM postpass_pointpolygon WHERE ${theme ? themeSql(kind as ThemeId) : SQL[kind as Place['kind']]} AND tags ? 'name' AND geom && ST_MakeEnvelope(${boxAround(at, radius)},4326) ORDER BY ${order} LIMIT 250`)
  const elements = rows.map((r) => ({ type: OSM_TYPE[r.osm_type], id: Math.abs(r.osm_id), tags: r.tags, lat: r.lat, lon: r.lon }))
  return { elements: elements.filter((e) => haversineKm(at, { lat: e.lat, lng: e.lon }) * 1000 <= radius) }
}

const metres = (s?: string) => { const n = Number.parseFloat(s ?? ''); return /^\d{1,4}(\.\d+)?( ?m)?$/.test(s ?? '') ? Math.round(n) : undefined }
/** Adds what a theme knows about a place. Heights are the ones mapped in OpenStreetMap, never computed. */
export function themed(p: Place, tags: Record<string, string>, id: ThemeId): Place {
  const t = THEMES[id], elevation = metres(tags.ele)
  const minor = id === 'more' && !tags.wikidata && !tags.wikipedia && !tags.tourism && !tags.natural && !tags.waterway && (/^(park|garden)$/.test(tags.leisure ?? '') || !!tags.amenity || /^(memorial|monument|church)$/.test(tags.historic ?? '')) || undefined
  return { ...p, minor, category: t.kind ? undefined : t.category ?? p.category, visitMinutes: t.viewOnly || t.kind ? undefined : t.visit ?? p.visitMinutes, elevation, viewOnly: t.viewOnly, what: tags.natural === 'volcano' ? 'Volcano' : t.one }
}

const weight = (t: Record<string, string>) => Object.keys(t).length + 3 * fameOf(t)
export async function nearby(at: LatLng, kind: Place['kind'] | ThemeId, radius: number, limit = 40): Promise<Place[]> {
  const theme = THEMES[kind as ThemeId]
  const key = `osm4:${kind}:${at.lat.toFixed(3)},${at.lng.toFixed(3)}:${radius}`
  const { value } = await cached(key, 7 * 86400, async () => {
    const around = `(around:${radius},${at.lat},${at.lng})`
    const q = `[out:json][timeout:20];(${theme ? themeFilter(kind as ThemeId, around) : FILTERS[kind as Place['kind']](around)});out center tags 250;`
    // Postpass answers in about a second; the Overpass servers are often full, so they are the backup.
    const j = process.env.OVERPASS_URL ? await overpass(q) : await postpass(at, kind, radius).catch(() => overpass(q))
    const seen = new Set<string>()
    return (j.elements as any[])
      .map((e) => { const p = toPlace(e, theme ? theme.kind ?? 'sight' : (kind as Place['kind'])); return { e, p: p && theme ? themed(p, e.tags, kind as ThemeId) : p } })
      .filter((x): x is { e: any; p: Place } => !!x.p && !(x.p.kind === 'sight' && closed(x.e.tags)) && !seen.has(x.p.name) && !!seen.add(x.p.name))
      // Known in more languages first, then the more fully described.
      .sort((a, b) => weight(b.e.tags) - weight(a.e.tags))
      .map((x) => x.p)
  }, { stale: 90 * 86400 })
  if (theme?.order === 'ele') return [...value].sort((a, b) => (b.elevation ?? 0) - (a.elevation ?? 0)).slice(0, limit)
  return kind === 'sight' || theme?.wikidata || theme?.rich ? value.slice(0, limit) : [...value].sort((a, b) => haversineKm(at, a) - haversineKm(at, b)).slice(0, limit)
}

/** Counts of what is mapped around a place; `classify` turns them into characteristics. */
export async function signals(at: LatLng): Promise<Signals> {
  const { value } = await cached(`signals:${at.lat.toFixed(2)},${at.lng.toFixed(2)}`, 30 * 86400, async () => {
    const env = `ST_MakeEnvelope(${boxAround(at, 17_000)},4326)`
    const [[a], [b]] = await Promise.all([
      sql(`SELECT count(*) FILTER (WHERE tags->>'natural' IN ('beach','reef')) AS beaches, count(*) FILTER (WHERE tags->>'place' IN ('island','islet')) AS islands, count(*) FILTER (WHERE tags->>'natural' IN ('peak','volcano')) AS peaks, max(CASE WHEN tags->>'natural' IN ('peak','volcano') AND tags->>'ele' ~ '^[0-9]{1,4}([.][0-9]+)?$' THEN (tags->>'ele')::numeric END) AS top, count(*) FILTER (WHERE tags ? 'historic' AND tags ? 'wikidata') AS historic, count(*) FILTER (WHERE tags->>'waterway'='waterfall') AS waterfalls, count(*) FILTER (WHERE tags->>'boundary'='national_park' OR tags->>'leisure'='nature_reserve') AS reserves FROM postpass_pointpolygon WHERE (tags->>'natural' IN ('beach','reef','peak','volcano') OR tags->>'waterway'='waterfall' OR (tags ? 'historic' AND tags ? 'wikidata') OR tags->>'place' IN ('island','islet') OR tags->>'boundary'='national_park' OR tags->>'leisure'='nature_reserve') AND geom && ${env}`, 25_000),
      sql(`SELECT coalesce(sum(ST_Area(ST_Intersection(ST_MakeValid(geom),${env}))),0)/ST_Area(${env}) AS share FROM postpass_polygon WHERE tags->>'natural' IN ('sand','dune','desert') AND geom && ${env} AND ST_Area(geom) > 0.0001`, 25_000).catch(() => [{ share: 0 }]),
    ])
    return { ...Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Number(v ?? 0)])), sandShare: Math.min(1, Number(b.share)) } as Signals
  })
  return value
}

/** Coral reefs as mapped in OpenStreetMap, simplified for the screen. */
export async function reefs(at: LatLng) {
  const { value } = await cached(`reefs:${at.lat.toFixed(2)},${at.lng.toFixed(2)}`, 30 * 86400, async () => {
    const rows = await sql(`SELECT tags->>'name' AS name, ST_AsGeoJSON(ST_SimplifyPreserveTopology(geom,0.0002),5) AS g FROM postpass_polygon WHERE tags->>'natural'='reef' AND geom && ST_MakeEnvelope(${boxAround(at, 30_000)},4326) ORDER BY ST_Area(geom) DESC LIMIT 400`)
    return { type: 'FeatureCollection' as const, features: rows.filter((r) => r.g).map((r) => ({ type: 'Feature' as const, properties: { name: r.name }, geometry: typeof r.g === 'string' ? JSON.parse(r.g) : r.g })) }
  })
  return value
}
