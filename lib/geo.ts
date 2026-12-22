import { createRequire } from 'node:module'
import reachRaw from './airport-reach.json'
import countriesRaw from 'world-countries'
import { airports as airportsRaw } from '@nwpr/airport-codes'
import { DESTINATIONS, isCity } from './environments'
import { LANDMARKS } from './landmarks'
import { haversineKm, norm } from './pure'
import type { City, LatLng } from './types'
export { haversineKm, norm }

const require = createRequire(import.meta.url)

export type Country = LatLng & {
  code: string; name: string; region: string; subregion: string; capital: string; also: string[]
  currencies: { code: string; name: string; symbol: string }[]; languages: string[]; area: number; drivingSide?: string
}
export const COUNTRIES: Country[] = (countriesRaw as any[]).map((c) => ({
  code: c.cca2, name: c.name.common, region: c.region, subregion: c.subregion, capital: c.capital?.[0] ?? '', also: c.altSpellings ?? [],
  currencies: Object.entries(c.currencies ?? {}).map(([code, v]: any) => ({ code, ...v })),
  languages: Object.values(c.languages ?? {}), area: c.area, lat: c.latlng[0], lng: c.latlng[1],
}))
const byCode = new Map(COUNTRIES.map((c) => [c.code, c]))
export const country = (code: string) => byCode.get(code.toUpperCase())
const ALIAS: Record<string, string> = { usa: 'US', america: 'US', uk: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', britain: 'GB', uae: 'AE', emirates: 'AE', holland: 'NL', korea: 'KR', czechia: 'CZ', 'czech republic': 'CZ', turkey: 'TR', burma: 'MM', 'ivory coast': 'CI', 'cape verde': 'CV', swaziland: 'SZ', macedonia: 'MK' }
let countryNames: Map<string, string> | undefined
/** Country code for a name people use, including common alternatives. */
export function countryCode(name: string) {
  // Two-letter codes are left out: "in", "is" and "to" are also words.
  countryNames ??= new Map([...COUNTRIES.flatMap((c) => c.also.filter((a) => a.length > 3).map((a) => [norm(a), c.code] as const)), ...COUNTRIES.map((c) => [norm(c.name), c.code] as const), ...Object.entries(ALIAS)])
  return countryNames.get(norm(name))
}

// GeoNames (CC BY 4.0) through all-the-cities; loaded once, on first use.
let cities: City[] | undefined
let cityById: Map<number, City>
let cityByName: Map<string, City[]> | undefined
function allCities() {
  if (!cities) {
    cities = (require('all-the-cities') as any[])
      .map((c) => ({ id: c.cityId, name: c.name, country: c.country, population: c.population, lat: c.loc.coordinates[1], lng: c.loc.coordinates[0] }))
      .sort((a, b) => b.population - a.population)
    cityById = new Map(cities.map((c) => [c.id, c]))
  }
  return cities
}
export const city = (id: number) => (allCities(), cityById.get(id))
export const citiesOf = (code: string, n = 12) => allCities().filter((c) => c.country === code).slice(0, n)
export const findCity = (name: string, code?: string) => {
  const q = norm(name)
  return exactCity(q, code) ?? allCities().find((c) => norm(c.name).startsWith(q) && (!code || c.country === code))
}
/** Biggest settlement within `km`, for judging how urban a spot is. */
export const biggestNear = (at: LatLng, km = 12) => allCities().find((c) => Math.abs(c.lat - at.lat) < 0.2 && haversineKm(c, at) < km)
/** Every city with exactly this name, largest first. */
export const citiesNamed = (name: string) => {
  if (!cityByName) { cityByName = new Map(); for (const c of allCities()) { const k = norm(c.name), l = cityByName.get(k); if (l) l.push(c); else cityByName.set(k, [c]) } }
  return cityByName.get(norm(name)) ?? []
}
/** Largest city with exactly this name. */
export const exactCity = (name: string, code?: string) => citiesNamed(name).find((c) => !code || c.country === code)
/** Largest cities within `km`, for regions without a travel guide of their own. */
export const citiesWithin = (at: LatLng, km: number, n = 12) => allCities().filter((c) => Math.abs(c.lat - at.lat) * 111 <= km && haversineKm(c, at) <= km).slice(0, n)
export const nearestCity = (at: LatLng) => { let best: City | undefined, d = Infinity; for (const c of allCities()) { const k = haversineKm(c, at); if (k < d) { d = k; best = c } } return best && { city: best, km: d } }

export type Airport = LatLng & { iata: string; name: string; city: string; country: string; tz?: string }
// The same airports under the codes they use now.
const RENAMED: Record<string, [string, string]> = { SXF: ['BER', 'Berlin Brandenburg Airport'], TSE: ['NQZ', 'Nursultan Nazarbayev International Airport'] }
const AIRPORTS: Airport[] = (airportsRaw as any[])
  .filter((a) => /^[A-Z]{3}$/.test(a.iata ?? ''))
  .map((a) => ({ iata: RENAMED[a.iata]?.[0] ?? a.iata, name: RENAMED[a.iata]?.[1] ?? a.name, city: a.city, country: a.country, lat: a.latitude, lng: a.longitude, tz: a.tz && a.tz !== '\\N' ? a.tz : undefined }))

// How many countries each airport had scheduled flights to: OpenFlights route data, 2014, with later moves (Berlin, Chengdu) carried over.
const REACH = reachRaw as Record<string, number>
// Closed to airlines, but still in the airport list.
const CLOSED = new Set(['THF', 'TXL', 'NAY', 'ISL', 'DIA'])
const FIELD = /air base|air force|naval|military|army|heliport|seaplane|aerodrome|air station|\(BA \d/i
export type NearAirport = Airport & { away: number }
/** Airports a traveller would use for a place, best first: near ones, and for a trip abroad those that connect to many countries. */
export function nearestAirports(at: LatLng, n = 3, within = 300, abroad = true): NearAirport[] {
  const reach = (a: Airport) => REACH[a.iata] ?? (/international/i.test(a.name) ? 2 : 0)
  const worth = (a: NearAirport) => a.away + (reach(a) ? 0 : 60) - (abroad ? 30 : 8) * Math.log2(reach(a) + 1)
  return AIRPORTS.filter((a) => !FIELD.test(a.name) && !CLOSED.has(a.iata)).map((a) => ({ ...a, away: Math.round(haversineKm(at, a)) })).filter((a) => a.away <= within).sort((a, b) => worth(a) - worth(b)).slice(0, n)
}
/** Minutes ahead of UTC on a date, from the nearest airport's time zone; read off the longitude where there is none. */
export function utcOffset(at: LatLng, date: string): number {
  const near = AIRPORTS.filter((a) => a.tz).map((a) => ({ a, d: haversineKm(at, a) })).sort((x, y) => x.d - y.d)[0]
  try {
    if (near.d < 800) {
      const m = new Intl.DateTimeFormat('en', { timeZone: near.a.tz, timeZoneName: 'longOffset' }).format(new Date(date + 'T12:00:00Z')).match(/GMT(?:([+-])(\d\d):(\d\d))?/)!
      return m[1] ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0
    }
  } catch { /* an unknown zone name falls through */ }
  return Math.round(at.lng / 15) * 60
}

export const airport = (iata: string) => AIRPORTS.find((a) => a.iata === iata)

export function searchAirports(q: string, n = 8) {
  const s = norm(q)
  const score = (a: Airport) => (a.iata.toLowerCase() === s ? 0 : norm(a.city) === s ? 1 : norm(a.city).startsWith(s) ? 2 : norm(a.name).includes(s) ? 3 : 9)
  // Within a tie, prefer commercial international airports, which the dataset marks in the name.
  const intl = (a: Airport) => (/international|heathrow|gaulle|haneda|narita/i.test(a.name) ? 0 : 1)
  return AIRPORTS.map((a) => [score(a), intl(a), a] as const).filter((x) => x[0] < 9)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map((x) => x[2])
}

export type SearchHit = LatLng & {
  type: 'country' | 'city' | 'landmark' | 'destination' | 'place'; id: string; name: string; detail: string; href: string
  code?: string // country
  wide?: boolean // too large to stay in one place: planning starts from towns inside it
}
export function search(q: string, n = 8, onlyCities = false): SearchHit[] {
  const s = norm(q)
  if (s.length < 2) return []
  const out: (SearchHit & { rank: number })[] = []
  const rank = (name: string) => { const m = norm(name); return m === s ? 0 : m.startsWith(s) ? 1 : m.split(/[\s-]+/).some((w) => w.startsWith(s)) ? 2 : 9 }
  if (!onlyCities) for (const c of COUNTRIES) { const r = rank(c.name); if (r < 9) out.push({ type: 'country', id: c.code, name: c.name, detail: c.subregion || c.region, href: `/country/${c.code}`, lat: c.lat, lng: c.lng, code: c.code, wide: true, rank: r }) }
  if (!onlyCities) for (const l of LANDMARKS) { const r = rank(l.name); if (r < 9) out.push({ type: 'landmark', id: l.slug, name: l.name, detail: `${l.city}, ${country(l.country)?.name}`, href: `/explore/${l.slug}`, lat: l.lat, lng: l.lng, code: l.country, rank: r + 0.1 }) }
  if (!onlyCities) for (const d of DESTINATIONS) if (!isCity(d) && country(d.country)?.name !== d.name) { const r = rank(d.name); if (r < 9) out.push({ type: 'destination', id: d.slug, name: d.name, detail: country(d.country)!.name, href: `/destination/${d.slug}`, lat: d.lat, lng: d.lng, code: d.country, wide: true, rank: r }) }
  let hits = 0
  for (const c of allCities()) {
    const r = rank(c.name)
    if (r < 2) { out.push({ type: 'city', id: String(c.id), name: c.name, detail: country(c.country)?.name ?? c.country, href: `/city/${c.id}`, lat: c.lat, lng: c.lng, code: c.country, rank: r + 0.2 }); if (++hits >= n) break }
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, n)
}
