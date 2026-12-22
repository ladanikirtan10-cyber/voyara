import { cached } from './cache'
import { AppError } from './errors'
import { destination, DESTINATIONS } from './environments'
import { citiesNamed, citiesWithin, city, country, countryCode, findCity, haversineKm, norm, search, type SearchHit } from './geo'
import { byId, type Found, geonames, guidePlaces, guideTowns, osmAt, osmPlaces, popFame, wikiRegion } from './providers/geocode'
import type { City } from './types'

// Any place on Earth, by name or by id. Nothing here depends on a list a developer has to maintain.

/** The place behind an id. Once seen it is kept, so a saved trip never depends on a gazetteer being up. */
export async function place(id: number): Promise<City | undefined> {
  if (!Number.isSafeInteger(id) || !id) return
  return city(id) ?? (await cached(`place:${id}`, 3650 * 86400, () => byId(id)).catch((e) => { if (e instanceof AppError && e.code === 'not_found') return { value: undefined }; throw e })).value
}

export const isWide = (c: City) => /^(region|islands|archipelago|mountains|desert|country)$/.test(c.kind ?? '') || (c.km ?? 0) > 45
export const where = (c: City) => [c.region, country(c.country)?.name].filter((x, i, a) => x && x !== c.name && a.indexOf(x) === i).join(', ')
const title = (s: string) => s[0].toUpperCase() + s.slice(1)

export type Hit = SearchHit & { fame: number }
const toHit = (c: Found): Hit => ({ type: 'place', id: String(c.id), name: c.name, detail: [title(c.kind ?? 'town'), where(c)].filter(Boolean).join(', '), href: `/city/${c.id}`, lat: c.lat, lng: c.lng, code: c.country, wide: isWide(c) || undefined, fame: c.fame })
const local = (name: string, n: number): Hit[] => search(name, n).map((h) => ({ ...h, fame: h.type === 'country' ? 0.9 : h.type === 'landmark' ? 0.75 : h.type === 'destination' ? 0.72 : popFame(city(+h.id)?.population ?? 0) }))

/** How a query names a hit: 2 for its full name (with or without its region), 1 for the start of it. */
function match(q: string, h: SearchHit) {
  const n = norm(h.name), s = norm(q.split(',')[0])
  if (n === s) return 2
  if (s.startsWith(n + ' ')) { const about = norm(h.detail); if (s.slice(n.length).trim().split(/\s+/).every((w) => about.includes(w))) return 2 }
  return n.startsWith(s) ? 1 : 0
}
const same = (a: Hit, b: Hit) => {
  if (norm(a.name) !== norm(b.name) || a.code !== b.code) return false
  const km = haversineKm(a, b)
  // A city-state is one destination, not a country and a city.
  if ((a.type === 'country') !== (b.type === 'country')) return (country(a.code!)?.area ?? 1e9) < 3000 || /^Country/.test(a.detail + b.detail)
  return km < (a.wide || b.wide ? 120 : 14)
}
/** One entry per real place. Earlier entries win, because the sources are listed most precise first. */
function merge(list: Hit[]) {
  const out: Hit[] = []
  for (const h of list) {
    const i = out.findIndex((x) => same(x, h))
    if (i < 0) { out.push({ ...h }); continue }
    const kept = out[i].type === 'country' && h.type === 'city' ? { ...h } : out[i]
    // The built-in list has no states; the others do, and same-named towns cannot be told apart without them.
    const detail = kept.type === 'city' && h.type === 'place' && h.detail.split(',').length > kept.detail.split(',').length ? h.detail : kept.detail
    out[i] = { ...kept, detail, fame: Math.max(out[i].fame, h.fame) }
  }
  return out
}
const order = (q: string, list: Hit[]) => [...list].sort((a, b) => match(q, b) * 2 + b.fame - (match(q, a) * 2 + a.fame))
function narrow(list: Hit[], quals: string[]) {
  let left = list
  for (const x of quals) {
    const code = countryCode(x), hit = left.filter((h) => (code && h.code === code) || norm(h.detail).includes(norm(x)))
    if (hit.length) left = hit
  }
  return left
}
const split = (q: string) => { const [name, ...quals] = q.split(',').map((x) => x.trim()).filter(Boolean); return { name: name ?? '', quals } }

/** While typing: the built-in list and GeoNames, which allow autocomplete. */
export async function suggest(q: string, n = 8): Promise<Hit[]> {
  const { name, quals } = split(q)
  if (norm(name).length < 2) return []
  const more = await geonames(name).catch(() => [])
  return order(q, narrow(merge([...local(name, quals.length ? 40 : n), ...more.map(toHit)]), quals)).slice(0, n)
}

const within = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new AppError('timeout', 'No answer in time.', 504)), ms))])
export type Answer = { hits: Hit[]; sure: boolean; down: string[] }
/** A submitted search: every gazetteer. `sure` is false when the traveller has to say which place they mean. */
export async function find(q: string): Promise<Answer> {
  const at = q.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/)
  if (at && Math.abs(+at[1]) <= 90 && Math.abs(+at[2]) <= 180) { const p = await osmAt({ lat: +at[1], lng: +at[2] }); return { hits: p ? [toHit(p)] : [], sure: !!p, down: [] } }
  const { name, quals } = split(q)
  if (norm(name).length < 2) return { hits: [], sure: false, down: [] }
  const got = await Promise.allSettled([within(geonames(name), 8000), within(osmPlaces(q), 12_000)])
  const down = ['GeoNames', 'OpenStreetMap'].filter((_, i) => got[i].status === 'rejected')
  const [gn, osm] = got.map((g) => (g.status === 'fulfilled' ? g.value : []) as (Found & { isCountry?: boolean })[])
  const fromOsm = osm.map((c): Hit => (c.isCountry && country(c.country) ? { ...toHit(c), type: 'country', id: c.country, href: `/country/${c.country}`, wide: true } : toHit(c)))
  const rank = (more: Hit[] = []) => order(q, narrow(merge([...local(name, 40), ...gn.map(toHit), ...fromOsm, ...more]), quals))
  let all = rank()
  // Travel regions that no map outlines, such as Patagonia, are known only to the travel guide. A village can share the
  // name (Cappadocia is one in Italy), so anything short of a well-known place is checked there too.
  if (!all.some((h) => match(q, h) === 2 && h.fame >= 0.6)) try { all = rank((await within(guidePlaces(name), 17_000)).map(toHit)) } catch {
    down.push('Wikivoyage')
    // It may be a region with a page of its own; "Patagonia, Argentina" should not end at a suburb because one site is busy.
    try { all = rank((await within(wikiRegion(name), 9000)).map(toHit)) } catch { down.push('Wikipedia') }
  }
  const exact = all.filter((h) => match(q, h) === 2), hits = (exact.length ? exact : all).slice(0, 8), top = hits[0]
  return { hits, down, sure: exact.length > 0 && !hits.slice(1).some((h) => h.fame > top.fame - 0.15)
    // Without the travel guide, a small village may be hiding a famous region of the same name.
    && !(down.includes('Wikivoyage') && hits.length > 1 && top.fame < 0.4) }
}

export type Base = { city: City; weight: number }
const spread = (list: Base[], n: number) => {
  const pick: City[] = [], left = [...list]
  while (pick.length < n && left.length) {
    // Popular first, then popular without a long haul from what is already chosen.
    left.sort((a, b) => worth(b, pick) - worth(a, pick))
    const next = left.shift()!
    if (pick.every((x) => haversineKm(x, next.city) > 40)) pick.push(next.city)
  }
  return line(pick)
}
const worth = (b: Base, pick: City[]) => b.weight / (1 + (pick.length ? Math.min(...pick.map((x) => haversineKm(x, b.city))) : 0) / 400)
/** Visits places in a sensible line: from one end, always on to the nearest one left. */
export function line(pick: City[]) {
  if (pick.length < 3) return pick
  const reach = (a: City) => Math.max(...pick.map((x) => haversineKm(x, a)))
  const start = [...pick].sort((a, b) => reach(b) - reach(a) || b.lat - a.lat)[0], out = [start], left = pick.filter((x) => x !== start)
  while (left.length) { left.sort((a, b) => haversineKm(out.at(-1)!, a) - haversineKm(out.at(-1)!, b)); out.push(left.shift()!) }
  return out
}
export const share = <T>(items: T[], nights: number) => { const list = items.slice(0, Math.max(1, nights)); return list.map((item, i) => ({ item, nights: Math.max(1, Math.floor(nights / list.length) + (i < nights % list.length ? 1 : 0)) })) }
const stay = (cities: City[], nights: number) => share(cities, nights).map((x) => ({ city: x.item, nights: x.nights }))

export const countryTowns = async (code: string): Promise<Found[]> => (await guideTowns(country(code)!.name).catch(() => [])).filter((t) => t.country === code)
/** Towns to stay in for a place too large for one hotel. A small place is its own base. */
export async function bases(c: City, nights: number): Promise<{ stops: { city: City; nights: number }[]; source: string }> {
  if (!isWide(c)) return { stops: [{ city: c, nights }], source: '' }
  const n = Math.max(1, Math.min(4, Math.round(nights / 3))), guide = await guideTowns(c.guide ?? c.name, c).catch(() => [])
  if (guide.length) return { stops: stay(spread(guide.map((t) => ({ city: t, weight: 10 ** (t.fame * 5) })), n), nights), source: 'Wikivoyage' }
  // A listed destination carries the id of the town it is best visited from.
  const home = c.id > 0 ? city(c.id) : undefined
  if (home && home.name !== c.name) return { stops: [{ city: home, nights }], source: 'Voyara' }
  const near = citiesWithin(c, Math.max(30, c.km ?? 60)).filter((x) => x.country === c.country)
  return near.length ? { stops: stay(spread(near.map((t) => ({ city: t, weight: Math.sqrt(t.population) })), n), nights), source: 'GeoNames' } : { stops: [{ city: c, nights }], source: '' }
}
/** Curated destinations are regions too: their guide towns, else the town they are planned from. */
export async function destinationPlace(slug: string): Promise<City | undefined> {
  const d = destination(slug) ?? DESTINATIONS.find((x) => x.slug === slug)
  const base = d && findCity(d.base, d.country)
  return d && base && { ...base, name: d.name, lat: d.lat, lng: d.lng, km: d.reach, kind: 'region', guide: d.name }
}

/** Where to stay for a landmark: the largest town close by, else the town it is usually visited from. */
export const townFor = (l: { lat: number; lng: number; city: string; country: string }) => citiesWithin(l, 30, 1).find((c) => c.country === l.country) ?? findCity(l.city, l.country)

/** Same-named cities of similar size, where guessing one would be wrong. */
export const rivals = (name: string, code?: string) => { const l = citiesNamed(name).filter((c) => !code || c.country === code); return l.length > 1 && l[1].population >= l[0].population * 0.5 ? l : [] }
