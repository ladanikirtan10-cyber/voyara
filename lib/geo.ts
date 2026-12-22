import { createRequire } from 'node:module'
import countriesRaw from 'world-countries'
import { airports as airportsRaw } from '@nwpr/airport-codes'
import { DESTINATIONS, isCity } from './environments'
import { LANDMARKS } from './landmarks'
import type { City, LatLng } from './types'

const require = createRequire(import.meta.url)

export type Country = LatLng & {
  code: string; name: string; region: string; subregion: string; capital: string
  currencies: { code: string; name: string; symbol: string }[]; languages: string[]; area: number; drivingSide?: string
}
export const COUNTRIES: Country[] = (countriesRaw as any[]).map((c) => ({
  code: c.cca2, name: c.name.common, region: c.region, subregion: c.subregion, capital: c.capital?.[0] ?? '',
  currencies: Object.entries(c.currencies ?? {}).map(([code, v]: any) => ({ code, ...v })),
  languages: Object.values(c.languages ?? {}), area: c.area, lat: c.latlng[0], lng: c.latlng[1],
}))
const byCode = new Map(COUNTRIES.map((c) => [c.code, c]))
export const country = (code: string) => byCode.get(code.toUpperCase())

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
/** Largest city with exactly this name. */
export const exactCity = (name: string, code?: string) => {
  if (!cityByName) { cityByName = new Map(); for (const c of allCities()) { const k = norm(c.name), l = cityByName.get(k); if (l) l.push(c); else cityByName.set(k, [c]) } }
  return cityByName.get(norm(name))?.find((c) => !code || c.country === code)
}

export type Airport = LatLng & { iata: string; name: string; city: string; country: string }
const AIRPORTS: Airport[] = (airportsRaw as any[])
  .filter((a) => /^[A-Z]{3}$/.test(a.iata ?? ''))
  .map((a) => ({ iata: a.iata, name: a.name, city: a.city, country: a.country, lat: a.latitude, lng: a.longitude }))

export const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().trim()

export function haversineKm(a: LatLng, b: LatLng) {
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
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

export type SearchHit = LatLng & { type: 'country' | 'city' | 'landmark' | 'destination'; id: string; name: string; detail: string; href: string }
export function search(q: string, n = 8, onlyCities = false): SearchHit[] {
  const s = norm(q)
  if (s.length < 2) return []
  const out: (SearchHit & { rank: number })[] = []
  const rank = (name: string) => { const m = norm(name); return m === s ? 0 : m.startsWith(s) ? 1 : m.split(/[\s-]+/).some((w) => w.startsWith(s)) ? 2 : 9 }
  if (!onlyCities) for (const c of COUNTRIES) { const r = rank(c.name); if (r < 9) out.push({ type: 'country', id: c.code, name: c.name, detail: c.subregion || c.region, href: `/country/${c.code}`, lat: c.lat, lng: c.lng, rank: r }) }
  if (!onlyCities) for (const l of LANDMARKS) { const r = rank(l.name); if (r < 9) out.push({ type: 'landmark', id: l.slug, name: l.name, detail: `${l.city}, ${country(l.country)?.name}`, href: `/explore/${l.slug}`, lat: l.lat, lng: l.lng, rank: r + 0.1 }) }
  if (!onlyCities) for (const d of DESTINATIONS) if (!isCity(d) && country(d.country)?.name !== d.name) { const r = rank(d.name); if (r < 9) out.push({ type: 'destination', id: d.slug, name: d.name, detail: country(d.country)!.name, href: `/destination/${d.slug}`, lat: d.lat, lng: d.lng, rank: r }) }
  let hits = 0
  for (const c of allCities()) {
    const r = rank(c.name)
    if (r < 2) { out.push({ type: 'city', id: String(c.id), name: c.name, detail: country(c.country)?.name ?? c.country, href: `/city/${c.id}`, lat: c.lat, lng: c.lng, rank: r + 0.2 }); if (++hits >= n) break }
  }
  return out.sort((a, b) => a.rank - b.rank).slice(0, n)
}
