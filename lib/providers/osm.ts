import { cached } from '../cache'
import { AppError } from '../errors'
import { getJson } from '../http'
import { haversineKm } from '../geo'
import type { LatLng, Place } from '../types'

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
  [/castle|ruins|archaeological_site|monument|memorial|fort/, 'history', 75], [/attraction/, 'sightseeing', 75],
]

export function toPlace(e: any, kind: Place['kind']): Place | null {
  const t = e.tags ?? {}
  const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon
  const name = t['name:en'] || t.name
  if (!name || lat == null) return null
  const tag = `${t.tourism ?? ''} ${t.historic ?? ''}`
  const [, category, visit] = CATEGORY.find(([re]) => re.test(tag)) ?? [null, 'sightseeing', 60]
  return {
    id: `osm:${e.type}/${e.id}`, name, kind, lat, lng, source: 'OpenStreetMap (ODbL)',
    category: kind === 'sight' ? category : undefined, visitMinutes: kind === 'sight' ? visit : undefined,
    openingHours: t.opening_hours, fee: t.charge || (t.fee === 'no' ? 'Free' : t.fee === 'yes' ? 'Paid (amount not published)' : undefined),
    website: t.website || t['contact:website'], cuisine: t.cuisine?.replaceAll(';', ', ').replaceAll('_', ' '),
    diet: Object.keys(t).filter((k) => k.startsWith('diet:') && /yes|only/.test(t[k])).map((k) => k.slice(5)).join(',') || undefined,
    stars: Number.parseInt(t.stars) || undefined,
    address: [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city']].filter(Boolean).join(', ') || undefined,
  }
}

const FILTERS: Record<Place['kind'], (a: string) => string> = {
  sight: (a) => `nwr["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]["wikidata"]${a};nwr["historic"~"^(castle|ruins|archaeological_site|monument|fort)$"]["wikidata"]${a};`,
  restaurant: (a) => `nwr["amenity"="restaurant"]["name"]${a};`,
  hotel: (a) => `nwr["tourism"="hotel"]["name"]${a};`,
}

const SQL: Record<Place['kind'], string> = {
  sight: `(tags->>'tourism' IN ('attraction','museum','gallery','viewpoint','zoo','theme_park','aquarium') OR tags->>'historic' IN ('castle','ruins','archaeological_site','monument','fort')) AND tags ? 'wikidata'`,
  restaurant: `tags->>'amenity'='restaurant'`,
  hotel: `tags->>'tourism'='hotel'`,
}
const OSM_TYPE: Record<string, string> = { N: 'node', W: 'way', R: 'relation' }

/** The same OpenStreetMap data from Geofabrik's Postpass service, in Overpass's element shape. */
async function postpass(at: LatLng, kind: Place['kind'], radius: number) {
  const dLat = radius / 111_320, dLng = Math.min(180, dLat / Math.max(0.01, Math.cos((at.lat * Math.PI) / 180)))
  const box = [Math.max(-180, at.lng - dLng), Math.max(-90, at.lat - dLat), Math.min(180, at.lng + dLng), Math.min(90, at.lat + dLat)].map((n) => n.toFixed(5))
  const order = kind === 'sight' ? '(SELECT count(*) FROM jsonb_object_keys(tags)) DESC' : `geom <-> ST_SetSRID(ST_MakePoint(${at.lng.toFixed(5)},${at.lat.toFixed(5)}),4326)`
  const sql = `SELECT osm_type, osm_id, tags, ST_X(ST_Centroid(geom)) AS lon, ST_Y(ST_Centroid(geom)) AS lat FROM postpass_pointpolygon WHERE ${SQL[kind]} AND tags ? 'name' AND geom && ST_MakeEnvelope(${box.join(',')},4326) ORDER BY ${order} LIMIT 250`
  const j = await getJson('https://postpass.geofabrik.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ 'options[geojson]': 'false', data: sql }), signal: AbortSignal.timeout(15_000) }, 'OpenStreetMap Postpass')
  if (!Array.isArray(j.result)) throw new AppError('provider_error', 'OpenStreetMap Postpass sent an unreadable reply.', 502)
  const elements = j.result.map((r: any) => ({ type: OSM_TYPE[r.osm_type], id: Math.abs(r.osm_id), tags: r.tags, lat: r.lat, lon: r.lon }))
  return { elements: elements.filter((e: any) => haversineKm(at, { lat: e.lat, lng: e.lon }) * 1000 <= radius) }
}

export async function nearby(at: LatLng, kind: Place['kind'], radius: number, limit = 40): Promise<Place[]> {
  const key = `osm:${kind}:${at.lat.toFixed(3)},${at.lng.toFixed(3)}:${radius}`
  const { value } = await cached(key, 7 * 86400, async () => {
    const q = `[out:json][timeout:20];(${FILTERS[kind](`(around:${radius},${at.lat},${at.lng})`)});out center tags 250;`
    // Postpass answers in about a second; the Overpass servers are often full, so they are the backup.
    const j = process.env.OVERPASS_URL ? await overpass(q) : await postpass(at, kind, radius).catch(() => overpass(q))
    const seen = new Set<string>()
    return (j.elements as any[])
      // Richer tagging is the only notability signal OSM offers.
      .map((e) => ({ e, p: toPlace(e, kind) }))
      .filter((x): x is { e: any; p: Place } => !!x.p && !seen.has(x.p.name) && !!seen.add(x.p.name))
      .sort((a, b) => Object.keys(b.e.tags).length - Object.keys(a.e.tags).length)
      .map((x) => x.p)
  })
  return kind === 'sight' ? value.slice(0, limit) : [...value].sort((a, b) => haversineKm(at, a) - haversineKm(at, b)).slice(0, limit)
}
