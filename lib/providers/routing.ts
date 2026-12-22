import { AppError, notConfigured } from '../errors'
import { getJson } from '../http'
import { cached } from '../cache'
import type { LatLng } from '../types'

export type Mode = 'drive' | 'walk' | 'transit'
export type Leg = { km: number; minutes: number }
export type Route = { mode: Mode; legs: Leg[]; km: number; minutes: number; line: [number, number][]; source: string }

const osrm = () => process.env.OSRM_URL || 'https://router.project-osrm.org'
const path = (pts: LatLng[]) => pts.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';')

const sum = (mode: Mode, legs: Leg[], line: [number, number][], source: string): Route => ({
  mode, legs, line, source, km: legs.reduce((s, l) => s + l.km, 0), minutes: legs.reduce((s, l) => s + l.minutes, 0),
})

/** Metres from a mapped road beyond which a place counts as having no road. */
export const OFF_ROAD = 3000
const offRoad = (): never => { throw new AppError('no_road', 'No road is mapped to one of these places, so there is no route to draw. It may need a boat, a flight or a trail.', 422) }

const osrmRoute = async (base: string, pts: LatLng[]) => (await cached(`osrm2:${base}:${path(pts)}`, 7 * 86400, async () => {
  const j = await getJson(`${base}/${path(pts)}?overview=full&geometries=geojson`, {}, 'OSRM routing')
  // OSRM moves each point to its nearest road, however far: a Maldivian island lands on a street in India.
  if ((j.waypoints ?? []).some((x: any) => x.distance > OFF_ROAD)) return null
  const r = j.routes[0]
  return { legs: r.legs.map((l: any) => ({ km: l.distance / 1000, minutes: l.duration / 60 })) as Leg[], line: r.geometry.coordinates as [number, number][] }
})).value ?? offRoad()

export async function route(pts: LatLng[], mode: Mode): Promise<Route> {
  if (mode === 'drive') {
    const v = await osrmRoute(`${osrm()}/route/v1/driving`, pts)
    return sum(mode, v.legs, v.line, 'OSRM on OpenStreetMap roads, without live traffic')
  }
  const key = process.env.GOOGLE_ROUTES_API_KEY
  if (mode === 'walk' && !key) {
    const v = await osrmRoute(`${process.env.OSRM_FOOT_URL || 'https://routing.openstreetmap.de/routed-foot'}/route/v1/foot`, pts)
    return sum(mode, v.legs, v.line, 'OSRM on OpenStreetMap footpaths (FOSSGIS)')
  }
  // No free service covers timetables worldwide; the client offers a Google Maps link instead.
  if (!key) throw new AppError('no_timetables', 'Public transport times are not available inside Voyara.', 503)
  const legs: Leg[] = [], line: [number, number][] = []
  const wp = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } })
  for (let i = 1; i < pts.length; i++) {
    const j = await getJson('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline' },
      body: JSON.stringify({ origin: wp(pts[i - 1]), destination: wp(pts[i]), travelMode: mode === 'walk' ? 'WALK' : 'TRANSIT', polylineEncoding: 'GEO_JSON_LINESTRING' }),
    }, 'Google Routes')
    const r = j.routes?.[0]
    if (!r) throw notConfigured('A route for this mode between these points', 'a different travel mode')
    legs.push({ km: (r.distanceMeters ?? 0) / 1000, minutes: parseInt(r.duration) / 60 })
    line.push(...r.polyline.geoJsonLinestring.coordinates)
  }
  return sum(mode, legs, line, 'Google Routes')
}

/** Driving time/distance matrix, for scheduling. */
export async function table(pts: LatLng[]): Promise<{ km: (number | null)[][]; minutes: (number | null)[][]; off: number[]; at: [number, number][] }> {
  const { value } = await cached(`osrmt3:${path(pts)}`, 7 * 86400, async () => {
    const j = await getJson(`${osrm()}/table/v1/driving/${path(pts)}?annotations=duration,distance`, {}, 'OSRM routing')
    const by = (m: (number | null)[][], k: number) => m.map((r) => r.map((d) => (d == null ? null : d / k)))
    return { km: by(j.distances, 1000), minutes: by(j.durations, 60), off: (j.sources ?? []).map((x: any) => x.distance ?? 0), at: (j.sources ?? []).map((x: any) => x.location) }
  })
  return value
}
