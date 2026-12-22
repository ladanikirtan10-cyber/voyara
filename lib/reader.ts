import { country, countryCode, findCity, norm } from './geo'
import { chooseStops, type Found, type Named } from './parse'
import { landmark } from './landmarks'
import { bases, countryTowns, destinationPlace, find, type Hit, isWide, place, townFor } from './places'
import type { City } from './types'

// Turns the names in a message into real places, asking the worldwide gazetteers about any the built-in list lacks.

export type Reading = { cities: { city: City; nights?: number; at: number }[]; ask?: string; missing: string[]; used: Set<string> }
const full = (h: Hit) => { const d = h.detail.split(', '); return [h.name, ...(h.type === 'place' || d.length > 2 ? d.slice(1) : h.type === 'country' ? [] : d)].join(', ') }
const kindOf = (h: Hit) => (h.type === 'country' ? 'country' : h.type === 'place' ? h.detail.split(',')[0].toLowerCase() : '')

export const cityOf = async (h: Hit): Promise<City | undefined> => {
  if (h.type === 'city' || h.type === 'place') return place(+h.id)
  if (h.type === 'landmark') { const l = landmark(h.id); return l && townFor(l) }
  if (h.type === 'destination') return destinationPlace(h.id)
  if (h.type === 'country') { const c = country(h.id)!; return { id: 0, name: c.name, country: c.code, population: 0, lat: c.lat, lng: c.lng, kind: 'country', km: Math.sqrt(c.area) / 2 } }
}
const says = (h: Hit, after: string) => { const code = countryCode(after); return (!!code && code === h.code) || norm(h.detail).includes(norm(after)) }

export async function readPlaces(f: Found): Promise<Reading> {
  const out: Reading = { cities: f.cities.map((c) => ({ ...c, at: c.at ?? 0 })), missing: [], used: new Set() }
  const spent = new Set<string>(), only = f.countries.length === 1 ? country(f.countries[0])!.name : undefined
  for (const u of (f.unknown ?? []).slice(0, 8)) {
    if (spent.has(u.name)) continue
    const got = await lookup(u, u.after ?? only)
    const told = !!u.after && !!got.hits[0] && says(got.hits[0], u.after)
    if (told) { const code = countryCode(u.after!); if (code) out.used.add(code); else { spent.add(u.after!); out.cities = out.cities.filter((c) => norm(c.city.name) !== norm(u.after!)) } }
    const keep = (city?: City) => { if (city) out.cities.push({ city, nights: u.nights, at: u.at }) }
    // "Paris, Rome": the second name did not narrow the first, so the city we already knew stands.
    if (u.maybe && u.after && !told && got.sure) { keep(u.maybe); continue }
    if (u.guess) { if (got.sure && got.hits[0].fame >= u.guess) keep(await cityOf(got.hits[0])); continue }
    if (!got.hits.length) { if (u.maybe) keep(u.maybe); else out.missing.push(u.name); continue }
    if (got.sure) { keep((await cityOf(got.hits[0])) ?? u.maybe); continue }
    const names = [...new Map(got.hits.slice(0, 6).map((h) => [full(h), h])).entries()]
    out.ask ??= `${got.hits.some((h) => norm(h.name) === norm(u.name)) ? `There is more than one ${u.name}. Which do you mean?` : `I found no exact match for ${u.name}. Did you mean one of these?`}\n${names.map(([n, h]) => `• ${n}${kindOf(h) ? ` (${kindOf(h)})` : ''}`).join('\n')}\nReply with the full name, such as “${names[0][0]}”.`
  }
  out.cities.sort((a, b) => a.at - b.at)
  return out
}
async function lookup(u: Named, about?: string) {
  const a = await find(about ? `${u.name}, ${about}` : u.name)
  // OpenStreetMap answers nothing when the second part is another place rather than a region.
  return a.hits.length || !about ? a : find(u.name)
}

const guideFor = async (codes: string[]) => (await Promise.all(codes.map(countryTowns))).flat().map((t) => ({ city: t, weight: t.fame }))
/** Stops for a request: named places first, towns inside any country or region that is too wide to stay in once. */
export async function stopsFor(f: Found, nights?: number): Promise<{ stops: { city: City; nights: number }[]; ask?: string; missing: string[]; chosen: string[] }> {
  const r = await readPlaces(f)
  if (r.ask) return { stops: [], ask: r.ask, missing: r.missing, chosen: [] }
  const chosen: string[] = [], cities = [...r.cities]
  if (!cities.length && !f.landmarks.length) {
    if (!f.countries.length || r.missing.length) return { stops: [], missing: r.missing, chosen }
    return { stops: chooseStops(f, nights, await guideFor(f.countries)), missing: r.missing, chosen: f.countries.map((c) => country(c)!.name) }
  }
  // "Japan and Paris": a country named beside other places, without a place of its own, still gets a stop.
  const seen = new Set([...cities.map((c) => c.city.country), ...f.landmarks.map((l) => findCity(l.city, l.country)?.country), ...r.used])
  for (const code of f.countries) if (!seen.has(code)) {
    const c = country(code)!, own = f.countryNights?.[code]
    // "4 days in the Maldives and 3 in Hallstatt": the country has its own length, and is opened into towns below.
    if (own) { cities.push({ city: (await cityOf({ type: 'country', id: code } as Hit))!, nights: own, at: f.countryAt?.[code] ?? 99 }); continue }
    const [top] = chooseStops({ countries: [code], cities: [], landmarks: [] }, 2, await guideFor([code]))
    if (top) { cities.push({ city: top.city, at: f.countryAt?.[code] ?? 99 }); chosen.push(c.name) }
  }
  const plan = chooseStops({ ...f, cities: cities.sort((a, b) => a.at - b.at) }, nights)
  const stops: { city: City; nights: number }[] = []
  for (const s of plan) {
    if (!isWide(s.city)) { stops.push(s); continue }
    chosen.push(s.city.name)
    if (s.city.kind === 'country') stops.push(...chooseStops({ countries: [s.city.country], cities: [], landmarks: [] }, s.nights, await guideFor([s.city.country])))
    else stops.push(...(await bases(s.city, s.nights)).stops)
  }
  return { stops: stops.slice(0, 8), missing: r.missing, chosen }
}
/** One place from free text, for tools and single questions. */
export async function onePlace(q: string): Promise<City | undefined> { const a = await find(q); return a.hits[0] && cityOf(a.hits[0]) }
