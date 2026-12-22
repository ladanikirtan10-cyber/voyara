import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { pricesFor } from './prices'
import { type Allowances, type Category, CATEGORIES, computeBudget, isStay, savings, type Selections } from './budget'
import { query } from './db'
import { AppError } from './errors'
import { airport, biggestNear, country, haversineKm, norm } from './geo'
import { airMinutes, journeys } from './journeys'
import { flightLinks, hotelLink, stayLinks } from './links'
import { isWide, place as placeById, where } from './places'
import { LANDMARKS } from './landmarks'
import { addDays, plan, straightLine, type Travel } from './planner'
import { flightsReady, searchFlights, type FlightQuery } from './providers/flights'
import { rates } from './providers/fx'
import { hotelsReady, nights, searchHotels } from './providers/hotels'
import { nearby } from './providers/osm'
import { heights } from './providers/weather'
import { OFF_ROAD, table } from './providers/routing'
import type { City, Day, FlightOffer, HotelOffer, LatLng, Place, Stay, TripConfig } from './types'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)), 'not a real date')
const iata = z.string().regex(/^[A-Z]{3}$/)
const currency = z.string().regex(/^[A-Z]{3}$/)
const pace = z.enum(['relaxed', 'balanced', 'packed'])

export const configSchema = z.object({
  startDate: date,
  originCity: z.string().max(80).optional(),
  originAirport: iata.optional(),
  stops: z.array(z.object({ cityId: z.number().int(), nights: z.number().int().min(1).max(30) })).min(1).max(8),
  adults: z.number().int().min(1).max(9),
  childrenAges: z.array(z.number().int().min(0).max(17)).max(6).default([]),
  rooms: z.number().int().min(1).max(5).default(1),
  currency: currency.default('USD'),
  budget: z.number().positive().max(1e10).optional(),
  style: z.enum(['budget', 'premium', 'luxury']).default('premium'),
  pace: pace.default('balanced'),
  interests: z.array(z.string().max(30)).max(12).default([]),
  food: z.enum(['any', 'vegetarian', 'vegan', 'halal']).default('any'),
  transport: z.enum(['public', 'taxi', 'car']).default('public'),
  include: z.array(z.string().max(80)).max(60).default([]),
  exclude: z.array(z.string().max(80)).max(200).default([]),
  dayPace: z.record(z.string(), pace).default({}),
})

/** Every field optional and no defaults filled in: a patch must only touch what the caller sent. */
const patchSchema = z.object(Object.fromEntries(Object.entries(configSchema.shape).map(([k, s]) => [k, (s instanceof z.ZodDefault ? s.unwrap() as z.ZodType : s).optional()]))).extend({ budget: configSchema.shape.budget.nullable() }) as unknown as z.ZodType<Partial<Omit<TripConfig, 'budget'>> & { budget?: number | null }>

type Pool = Record<string, Place[]>
type Row = { id: string; title: string; config: TripConfig; places: Pool; allowances: Allowances; selections: Selections; updated_at: string }

async function row(userId: string, id: string): Promise<Row> {
  if (!z.uuid().safeParse(id).success) throw new AppError('not_found', 'Trip not found.', 404)
  const [r] = await query<Row>('SELECT * FROM trips WHERE id=$1 AND user_id=$2', [id, userId])
  if (!r) throw new AppError('not_found', 'Trip not found.', 404)
  return r
}

const stopCities = async (c: TripConfig): Promise<City[]> => {
  const out: City[] = [] // one after the other: the gazetteers ask for that
  for (const s of c.stops) {
    const x = out.find((y) => y.id === s.cityId) ?? (await placeById(s.cityId))
    if (!x) throw new AppError('invalid', `Unknown place ${s.cityId}.`)
    out.push(x)
  }
  return out
}

/** Curated landmarks plus OpenStreetMap places around a stop. A failing source is reported, not hidden. */
async function poolFor(c: City, warnings: string[], nights = 3): Promise<Place[]> {
  const marks: Place[] = LANDMARKS.filter((l) => !l.viewOnly && l.country === c.country && haversineKm(l, c) < 160)
  const got = await Promise.allSettled([nearby(c, 'sight', 12000, 60), nearby(c, 'restaurant', 5000, 150)])
  const [sights, food] = got.map((g) => (g.status === 'fulfilled' ? g.value : null))
  if (!sights || !food) warnings.push(`OpenStreetMap did not answer for ${c.name}, so suggestions there may be incomplete.`)
  const osm = [...(sights ?? [])]
  const add = (more: Place[]) => osm.push(...more.filter((p) => !osm.some((x) => x.id === p.id || (x.name === p.name && haversineKm(x, p) < 1))))
  const worth = () => marks.length + osm.filter((p) => !p.minor).length
  // Villages, islands and parks have few entries close by. Look for anything named nearby, then for well-known sights a
  // day trip away. Squares and small places of worship only fill what is left, one a night.
  if (sights && worth() < nights * 4) {
    const more = await nearby(c, 'more', 25000, 80).catch(() => [])
    add(more.filter((p) => !p.minor))
    if (worth() < nights * 3) add(await nearby(c, 'sight', 60000, 40).catch(() => []))
    add(more.filter((p) => p.minor).sort((a, b) => haversineKm(c, a) - haversineKm(c, b)).slice(0, nights))
    if (worth() < 3) warnings.push(`Few places to visit are mapped around ${c.name}, so some days there are left open.`)
  }
  // One place is often mapped twice, as its outline and as a point, or already stands in our own landmark list.
  for (let i = osm.length; i--;) if ([...marks, ...osm.slice(0, i)].some((x) => norm(x.name) === norm(osm[i].name) && haversineKm(x, osm[i]) < 3)) osm.splice(i, 1)
  const seen = [...marks, ...osm.filter((p) => !p.minor)].sort((a, b) => known(b) - known(a)).filter((p) => haversineKm(p, c) < 35).slice(0, 14)
  const eat = food && food.length < 6 ? [...food, ...(await nearby(c, 'restaurant', 25000, 60).catch(() => [])).filter((p) => !food.some((x) => x.id === p.id))] : [...(food ?? [])]
  // Sights often lie away from the point a gazetteer calls the centre, so look for meals where the days are spent.
  for (let n = 0; food && n < 3; n++) {
    const bare = seen.find((p) => !eat.some((f) => haversineKm(p, f) < 1.5) && seen.filter((q) => haversineKm(p, q) < 2).length > 1)
    if (!bare) break
    const more = (await nearby(bare, 'restaurant', 2500, 60).catch(() => [])).filter((p) => !eat.some((x) => x.id === p.id))
    if (!more.length) break
    eat.push(...more)
  }
  return [...marks, ...osm.filter((p) => !marks.some((m) => haversineKm(m, p) < 0.25)), ...eat]
}

const known = (p: Place) => (p.id.startsWith('lm:') ? 20 : p.fame ?? 0)
/** Where visitors spend their time in a town. A gazetteer's point can be the airport or a suburb, ten kilometres from every sight. */
export function heart<T extends LatLng>(c: T, places: Place[]): T {
  const top = places.filter((p) => p.kind === 'sight' && !p.minor && haversineKm(c, p) < 15).sort((a, b) => known(b) - known(a)).slice(0, 15)
  if (top.length < 6) return c
  const mid = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]
  const at = { lat: mid(top.map((p) => p.lat)), lng: mid(top.map((p) => p.lng)) }
  return haversineKm(c, at) > 3 ? { ...c, ...at } : c
}

const stopReach = (c: City) => Math.min(15_000, Math.max(OFF_ROAD, (c.km ?? 0) * 700))
/** Road matrix for the places most likely to be scheduled; anything else falls back to a labelled estimate. */
async function travelFor(cities: City[], pool: Pool): Promise<Travel> {
  const maps = await Promise.all(cities.map(async (c) => {
    const pts: LatLng[] = [c, ...(pool[c.id] ?? []).filter((p) => p.kind === 'sight').slice(0, 60)]
    const t = await table(pts).catch(() => null).then((x) => x && { ...x, off: [...x.off] })
    // The nearest road can be far below: a summit 600 m from a valley road is a climb or a cable car, not a walk.
    const above = t ? t.off.flatMap((d, i) => (i && d >= 150 && d <= 1000 ? [i] : [])).slice(0, 50) : []
    if (t && above.length) {
      const h = await heights([...above.map((i) => pts[i]), ...above.map((i) => ({ lng: t.at[i][0], lat: t.at[i][1] }))]).catch(() => [])
      above.forEach((i, n) => { if (Math.abs(h[n] - h[n + above.length]) > 120) t.off[i] = Infinity })
    }
    // A sight more than a kilometre from any road is a hike, a cable car or a boat, not a drive. The centre of an island or
    // park may sit further from one and still be reached by it.
    return t && { t, idx: new Map(pts.map((p, i) => [`${p.lat},${p.lng}`, i])), stop: (i: number): boolean => i === 0, reach: (i: number) => (i ? 1000 : stopReach(c)) }
  }))
  const inter = cities.length > 1 ? await table(cities).catch(() => null) : null
  if (inter) maps.push({ t: inter, idx: new Map(cities.map((p, i) => [`${p.lat},${p.lng}`, i])), stop: () => true, reach: (i) => stopReach(cities[i]) })
  return (a, b) => {
    for (const m of maps) {
      const i = m?.idx.get(`${a.lat},${a.lng}`), j = m?.idx.get(`${b.lat},${b.lng}`)
      if (!m || (i == null && j == null)) continue
      if (i == null || j == null) {
        // One end is a restaurant or a hotel, which the matrix leaves out. The other may still be known to have no road.
        const k = (i ?? j)!
        if (!m.stop(k) && (m.t.off[k] ?? 0) > m.reach(k) && (m.t.off[0] ?? 0) <= m.reach(0) && haversineKm(a, b) > 0.5) return { ...straightLine(a, b), km: haversineKm(a, b), basis: 'no road' }
        continue
      }
      const km = m.t.km[i]?.[j], minutes = m.t.minutes[i]?.[j], off = [i, j].map((k) => m.t.off[k] ?? 0), ok = off.every((d, n) => d <= m.reach([i, j][n]))
      // What the router leaves out between the road and the door is walked, at 4 km/h with a third added for bends.
      const foot = off.map((d, n) => (m.stop([i, j][n]) || d < 300 ? 0 : d)).reduce((x, y) => x + y) / 1000
      if (km != null && minutes != null && ok) return foot ? { km: Math.max(km + foot, haversineKm(a, b)), minutes: Math.ceil(minutes + foot * 20), basis: 'straight-line estimate' } : { km, minutes: km < 0.2 ? 0 : Math.ceil(minutes), basis: 'routed' }
      // The router answered and knows no road. On an unmapped island a short hop is still a walk; further away means water.
      const flat = straightLine(a, b), unmapped = (m.t.off[0] ?? 0) > m.reach(0)
      return unmapped && haversineKm(a, b) < 3 ? flat : { ...flat, km: haversineKm(a, b), basis: 'no road' }
    }
    return straightLine(a, b)
  }
}

async function replan(id: string, c: TripConfig, pool: Pool, stays: Selections['hotels'] = {}) {
  // Each day starts from the chosen hotel, or from the middle of the sights until there is one.
  const cities = (await stopCities(c)).map((x, i) => { const h = stays[i]; return h?.lat != null && h.lng != null ? { ...x, lat: h.lat, lng: h.lng } : isWide(x) ? x : heart(x, pool[x.id] ?? []) })
  const days = plan(c, cities, pool, await travelFor(cities, pool))
  await query('DELETE FROM itinerary_days WHERE trip_id=$1', [id])
  for (const d of days) {
    await query('INSERT INTO itinerary_days VALUES ($1,$2,$3,$4,$5,$6)', [id, d.index, d.date, d.cityId, d.cityName, d.kind])
    for (const [i, a] of d.activities.entries()) await query('INSERT INTO activities VALUES ($1,$2,$3,$4)', [id, d.index, i, JSON.stringify(a)])
  }
}

async function note(cities: City[]) {
  for (const x of cities) {
    const k = country(x.country)!
    await query('INSERT INTO destinations VALUES ($1,$2) ON CONFLICT DO NOTHING', [k.code, k.name])
    await query('INSERT INTO cities VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [x.id, x.country, x.name, x.lat, x.lng])
  }
}
const total = (t: { id: string; budget: ReturnType<typeof computeBudget> }) => query('INSERT INTO budget_breakdowns (trip_id,currency,total,data) VALUES ($1,$2,$3,$4)', [t.id, t.budget.currency, t.budget.total, JSON.stringify(t.budget)])

export async function createTrip(userId: string, input: unknown, title?: string) {
  const c = configSchema.parse(input) as TripConfig
  if (c.startDate < new Date().toISOString().slice(0, 10)) throw new AppError('invalid', 'The start date is in the past.')
  const cities = await stopCities(c), warnings: string[] = [], pool: Pool = {}
  for (const [i, x] of cities.entries()) pool[x.id] ??= await poolFor(x, warnings, c.stops[i].nights)
  await note(cities)
  const id = randomUUID()
  await query('INSERT INTO trips (id,user_id,title,config,places) VALUES ($1,$2,$3,$4,$5)', [id, userId, title?.slice(0, 120) || [...new Set(cities.map((x) => x.name))].join(', '), JSON.stringify(c), JSON.stringify(pool)])
  await replan(id, c, pool)
  await total(await getTrip(userId, id))
  return { id, warnings }
}

const stopDates = (c: TripConfig) => {
  let d = c.startDate
  return c.stops.map((s) => { const checkin = d; d = addDays(d, s.nights); return { checkin, checkout: d } })
}

async function latestOffers<T>(userId: string, kind: 'hotel' | 'flight', tripId: string, key: string): Promise<T[]> {
  const rows = await query<{ data: T }>(
    `SELECT p.data FROM price_records p WHERE p.search_id = (SELECT id FROM ${kind}_searches WHERE user_id=$1 AND params->>'tripId'=$2 AND params->>'key'=$3 ORDER BY created_at DESC LIMIT 1)`,
    [userId, tripId, key])
  return rows.map((r) => r.data)
}

export async function getTrip(userId: string, id: string) {
  const r = await row(userId, id)
  const ds = await query('SELECT idx, to_char(date, \'YYYY-MM-DD\') AS date, city_id::float8 AS city_id, city_name, kind FROM itinerary_days WHERE trip_id=$1 ORDER BY idx', [id])
  const as = await query('SELECT day_idx, data FROM activities WHERE trip_id=$1 ORDER BY day_idx, position', [id])
  const days: Day[] = ds.map((d) => ({ index: d.idx, date: d.date, cityId: d.city_id, cityName: d.city_name, kind: d.kind, activities: as.filter((a) => a.day_idx === d.idx).map((a) => a.data) }))
  const fx = await rates(r.config.currency).catch(() => null)
  const dates = stopDates(r.config), cities = await stopCities(r.config)
  const stops = r.config.stops.map((s, i) => ({ ...s, ...dates[i], name: cities[i].name, country: cities[i].country, region: cities[i].region, kind: cities[i].kind, lat: cities[i].lat, lng: cities[i].lng }))
  const legs = journeys(stops, stops.map((s, i) => i > 0 && days.some((d) => d.date === s.checkin && d.activities.some((a) => a.type === 'transfer' && a.travel && !a.travel.minutes))), r.config)
  const budget = computeBudget(r.config, days, r.selections, r.allowances, fx?.rates ?? null, Date.now(), legs, pricesFor(stops))
  const hotels: Record<string, HotelOffer[]> = {}
  for (const i of Object.keys(r.selections.hotels ?? {})) hotels[i] = await latestOffers<HotelOffer>(userId, 'hotel', id, i)
  const flights = await Promise.all(Object.keys(r.selections.flights ?? {}).map(async (key) => ({ key, offers: await latestOffers<FlightOffer>(userId, 'flight', id, key) })))
  const placed = new Set(days.flatMap((d) => d.activities.flatMap((a) => a.place?.id ?? [])))
  const pool = Object.values(r.places).flat()
  return {
    id, title: r.title, config: r.config, days, selections: r.selections, allowances: r.allowances, budget, fx: fx && { date: fx.date, source: fx.source },
    savings: savings(budget, r.config, r.selections, { hotels, flights }, fx?.rates ?? null),
    stops, journeys: legs.map((j) => ({ ...j, fare: r.selections.fares?.[j.id]?.sig === j.sig ? r.selections.fares[j.id] : undefined, flight: r.selections.flights?.[j.id], links: j.from && j.to ? flightLinks({ from: j.from.iata, to: j.to.iata, depart: j.depart, return: j.return, adults: r.config.adults, childrenAges: r.config.childrenAges, cabin: 'economy' }) : [] })),
    evidence: evidence(days, budget, !!fx), live: { hotels: hotelsReady(), flights: flightsReady() },
    unscheduled: pool.filter((p) => r.config.include.includes(p.id) && !placed.has(p.id)).map((p) => p.name),
  }
}

export type Evidence = { what: string; status: 'verified' | 'estimated' | 'unavailable'; detail: string }
/** What in this trip is a sourced fact, what is our arithmetic, and what nobody could tell us. */
function evidence(days: Day[], b: ReturnType<typeof computeBudget>, fx: boolean): Evidence[] {
  const acts = days.flatMap((d) => d.activities), sights = acts.filter((a) => a.type === 'sight' && a.place), hours = sights.filter((a) => a.place!.openingHours).length
  const legs = acts.filter((a) => a.travel && a.travel.km > 0.2), routed = legs.filter((a) => a.travel!.basis === 'routed').length, away = legs.filter((a) => a.travel!.basis === 'no road').length
  const out: Evidence[] = []
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`
  if (sights.length) out.push({ what: 'Places to visit', status: 'verified', detail: `${n(sights.length, 'visit')} at real, mapped locations. Visit lengths are our planning estimate.` })
  else out.push({ what: 'Places to visit', status: 'unavailable', detail: 'No source lists places to visit here, so the days are open.' })
  if (hours) out.push({ what: 'Opening hours', status: 'verified', detail: `Published for ${hours} of ${n(sights.length, 'visit')}.` })
  if (sights.length > hours) out.push({ what: 'Opening hours', status: 'unavailable', detail: `Not published for ${n(sights.length - hours, 'visit')}. Check before you go.` })
  if (routed) out.push({ what: 'Travel times', status: 'verified', detail: `${n(routed, 'journey')} measured on real roads, without live traffic.` })
  if (legs.length > routed + away) out.push({ what: 'Travel times', status: 'estimated', detail: `${n(legs.length - routed - away, 'journey')} estimated from straight-line distance.` })
  if (away) out.push({ what: 'Travel times', status: 'unavailable', detail: `${n(away, 'journey')} with no road between the places. Look up boats or flights.` })
  const est = b.lines.filter((l) => l.status === 'estimate' && l.amount != null).map((l) => l.label.toLowerCase())
  if (est.length) out.push({ what: 'Costs', status: 'estimated', detail: `${[...new Set(est)].join(', ')}: planning assumptions you can change in the budget.` })
  if (b.missing.length) out.push({ what: 'Costs', status: 'unavailable', detail: `${[...new Set(b.missing)].join(', ')}: left out of the total until you add a price.` })
  if (!fx) out.push({ what: 'Exchange rates', status: 'unavailable', detail: 'The rate service did not answer, so amounts in other currencies are left out.' })
  return out
}
export type Trip = Awaited<ReturnType<typeof getTrip>>

export const listTrips = (userId: string) =>
  query(`SELECT t.id, t.title, t.config->>'startDate' AS "startDate", t.updated_at, (SELECT count(*)::int FROM itinerary_days d WHERE d.trip_id=t.id) AS days,
    (SELECT total FROM budget_breakdowns b WHERE b.trip_id=t.id ORDER BY computed_at DESC LIMIT 1) AS total, t.config->>'currency' AS currency, t.config->'stops' AS stops,
    (SELECT json_agg(json_build_object('id', c.id::float8, 'name', c.name, 'lat', c.lat, 'lng', c.lng)) FROM cities c WHERE c.id IN (SELECT (s->>'cityId')::bigint FROM jsonb_array_elements(t.config->'stops') s)) AS places FROM trips t WHERE user_id=$1 ORDER BY updated_at DESC`, [userId])

export const deleteTrip = async (userId: string, id: string) => { await row(userId, id); await query('DELETE FROM trips WHERE id=$1', [id]); return { ok: true } }

async function save(userId: string, r: Row, replanNeeded: boolean) {
  await query('UPDATE trips SET title=$2, config=$3, places=$4, allowances=$5, selections=$6, updated_at=now() WHERE id=$1',
    [r.id, r.title, JSON.stringify(r.config), JSON.stringify(r.places), JSON.stringify(r.allowances), JSON.stringify(r.selections)])
  if (replanNeeded) await replan(r.id, r.config, r.places, r.selections.hotels)
  const t = await getTrip(userId, r.id)
  await total(t)
  return t
}

const placeSchema = z.object({
  id: z.string().max(80), name: z.string().max(200), kind: z.enum(['sight', 'restaurant', 'hotel']), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  category: z.string().max(40).optional(), openingHours: z.string().max(500).optional(), fee: z.string().max(100).optional(), website: z.url({ protocol: /^https?$/ }).max(500).optional().catch(undefined),
  cuisine: z.string().max(200).optional(), diet: z.string().max(100).optional(), visitMinutes: z.number().int().min(10).max(720).optional(), stars: z.number().int().min(1).max(7).optional(), address: z.string().max(200).optional(), source: z.string().max(80),
  item: z.string().regex(/^Q\d{1,12}$/).optional(), wiki: z.string().max(250).optional(), fame: z.number().int().min(0).max(400).optional(),
})

/** A journey of the trip (see journeys.ts); the two older names still fill a whole budget line. */
const slot = z.string().regex(/^(home|out|back|leg\d|international|domestic)$/)

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('update'), patch: patchSchema }),
  z.object({ type: z.literal('rename'), title: z.string().min(1).max(120) }),
  z.object({ type: z.literal('addPlace'), place: placeSchema }),
  z.object({ type: z.literal('addPlaces'), places: z.array(placeSchema).min(1).max(12) }),
  z.object({ type: z.literal('removePlace'), placeId: z.string().max(80) }),
  z.object({ type: z.literal('addDays'), cityId: z.number().int(), days: z.number().int().min(-10).max(10) }),
  z.object({ type: z.literal('setDayPace'), day: z.number().int().min(0).max(120), pace }),
  z.object({ type: z.literal('setAllowance'), category: z.enum(Object.keys(CATEGORIES) as [Category, ...Category[]]), amount: z.number().min(0).max(1e10).nullable() }),
  z.object({ type: z.literal('selectHotel'), stop: z.number().int().min(0).max(7), offerId: z.string().max(4000) }),
  z.object({ type: z.literal('chooseStay'), stop: z.number().int().min(0).max(7), place: placeSchema, perNight: z.number().positive().max(1e9).nullable() }),
  z.object({ type: z.literal('clearHotel'), stop: z.number().int().min(0).max(7) }),
  z.object({ type: z.literal('setFare'), journey: z.string().max(12), total: z.number().positive().max(1e10).nullable() }),
  z.object({ type: z.literal('selectFlight'), key: slot, offerId: z.string().max(200) }),
  z.object({ type: z.literal('clearFlight'), key: slot }),
])

export async function act(userId: string, id: string, a: z.infer<typeof actionSchema>): Promise<Trip> {
  const r = await row(userId, id)
  const c = r.config, before = structuredClone(c)
  switch (a.type) {
    case 'rename': r.title = a.title; return save(userId, r, false)
    case 'setAllowance': if (a.amount == null) delete r.allowances[a.category]; else r.allowances[a.category] = a.amount; return save(userId, r, false)
    case 'update': {
      const next = configSchema.parse({ ...c, ...a.patch, budget: a.patch.budget === null ? undefined : a.patch.budget ?? c.budget }) as TripConfig
      const from = r.config.currency
      if (a.patch.startDate && a.patch.startDate !== c.startDate && a.patch.startDate < new Date().toISOString().slice(0, 10)) throw new AppError('invalid', 'The start date is in the past.')
      // Moving home to a new city without naming its airport must not keep the old one.
      if (a.patch.originCity && !a.patch.originAirport && a.patch.originCity !== c.originCity) delete next.originAirport
      if (a.patch.stops) {
        // A chosen hotel and a day's own pace belong to a town, not to a position in the list.
        const old = Object.entries(r.selections.hotels ?? {}), taken = new Set<string>(), hotels: NonNullable<Selections['hotels']> = {}
        next.stops.forEach((s, i) => { const h = old.find(([k]) => !taken.has(k) && c.stops[+k]?.cityId === s.cityId); if (h) { taken.add(h[0]); hotels[i] = h[1] } })
        r.selections.hotels = hotels
        if (JSON.stringify(next.stops) !== JSON.stringify(c.stops)) next.dayPace = {}
      }
      if (next.currency !== from) {
        const fx = await rates(from).catch(() => null)
        const k = fx?.rates[next.currency]
        if (!k) throw new AppError('fx_unavailable', `No exchange rate from ${from} to ${next.currency} is available right now.`, 502)
        for (const key of Object.keys(r.allowances) as Category[]) r.allowances[key] = Math.round(r.allowances[key]! * k)
        if (next.budget && a.patch.budget === undefined) next.budget = Math.round(next.budget * k)
      }
      r.config = next
      const fresh: string[] = []
      const at = await stopCities(next)
      await note(at)
      for (const [i, x] of at.entries()) r.places[x.id] ??= await poolFor(x, fresh, next.stops[i].nights)
      break
    }
    case 'addPlace': case 'addPlaces': for (const p of a.type === 'addPlace' ? [a.place] : a.places) {
      if (LANDMARKS.some((l) => l.id === p.id && l.viewOnly)) throw new AppError('view_only', `${p.name} is reached by a trek of several days, so Voyara cannot schedule it as a day visit.`)
      const near = (await stopCities(c)).map((x) => ({ x, km: haversineKm(x, p) })).sort((m, n) => m.km - n.km)[0]
      if (near.km > 160) throw new AppError('too_far', `${p.name} is ${Math.round(near.km)} km from the nearest stop. Add a stop closer to it first.`)
      const pool = (r.places[near.x.id] ??= [])
      if (!pool.some((x) => x.id === p.id)) pool.push(p as Place)
      c.include = [...new Set([...c.include, p.id])]
      c.exclude = c.exclude.filter((x) => x !== p.id)
    } break
    case 'removePlace':
      c.include = c.include.filter((x) => x !== a.placeId)
      c.exclude = [...new Set([...c.exclude, a.placeId])]
      break
    case 'addDays': {
      const s = c.stops.find((x) => x.cityId === a.cityId)
      if (!s) throw new AppError('invalid', 'That city is not part of this trip.')
      const n = s.nights + a.days
      if (n < 1 || n > 30) throw new AppError('invalid', 'A stop needs between 1 and 30 nights.')
      s.nights = n
      break
    }
    case 'setDayPace': c.dayPace = { ...c.dayPace, [a.day]: a.pace }; break
    case 'selectHotel': {
      // Prices always come from our own record of the provider response, never from the client.
      const o = (await latestOffers<HotelOffer>(userId, 'hotel', id, String(a.stop))).find((x) => x.offerId === a.offerId)
      if (!o) throw new AppError('expired', 'That offer is no longer in the latest search. Search again.', 409)
      r.selections.hotels = { ...r.selections.hotels, [a.stop]: o }
      return save(userId, r, true)
    }
    case 'chooseStay': {
      const s = stopDates(c)[a.stop], at = (await stopCities(c))[a.stop]
      if (!s) throw new AppError('invalid', 'No such stop.')
      if (haversineKm(at, a.place) > 60) throw new AppError('too_far', `${a.place.name} is too far from ${at.name}.`)
      const { id: placeId, name, lat, lng, address, stars } = a.place
      const stay: Stay = { placeId, name, lat, lng, address, stars, perNight: a.perNight, total: a.perNight && a.perNight * nights(s.checkin, s.checkout), currency: c.currency, status: 'user_entered', ...s, bookingUrl: hotelLink(name, at.name, { ...s, adults: c.adults, childrenAges: c.childrenAges, rooms: c.rooms, currency: c.currency }) }
      const had = r.selections.hotels?.[a.stop], was = had && isStay(had) ? had.placeId : undefined
      r.selections.hotels = { ...r.selections.hotels, [a.stop]: stay }
      return save(userId, r, was !== placeId)
    }
    case 'clearHotel': delete r.selections.hotels?.[a.stop]; return save(userId, r, true)
    case 'selectFlight': {
      const o = (await latestOffers<FlightOffer>(userId, 'flight', id, a.key)).find((x) => x.offerId === a.offerId)
      if (!o) throw new AppError('expired', 'That offer is no longer in the latest search. Search again.', 409)
      r.selections.flights = { ...r.selections.flights, [a.key]: o }
      return save(userId, r, false)
    }
    case 'setFare': {
      // The fare is stored with the exact journey it was found for, so a change of date or party makes it out of date.
      const j = (await getTrip(userId, id)).journeys.find((x) => x.id === a.journey)
      if (!j) throw new AppError('invalid', 'That journey is no longer part of this trip.')
      const fares = { ...r.selections.fares }
      if (a.total == null) delete fares[j.id]; else fares[j.id] = { sig: j.sig, total: a.total, currency: c.currency }
      r.selections.fares = fares
      return save(userId, r, false)
    }
    case 'clearFlight': delete r.selections.flights?.[a.key]; return save(userId, r, false)
  }
  // A quote is only valid for the dates and party it was issued for.
  const was = before, now = r.config, party = was.adults !== now.adults || String(was.childrenAges) !== String(now.childrenAges), rooms = party || was.rooms !== now.rooms
  const moved = was.startDate !== now.startDate || JSON.stringify(was.stops) !== JSON.stringify(now.stops) || was.originAirport !== now.originAirport || was.originCity !== now.originCity
  if (party || moved) delete r.selections.flights
  const dates = stopDates(r.config), at = await stopCities(r.config)
  for (const [i, h] of Object.entries(r.selections.hotels ?? {})) {
    const d = dates[+i]
    if (!rooms && d?.checkin === h.checkin && d.checkout === h.checkout) continue
    if (!d || !isStay(h)) { delete r.selections.hotels![i]; continue }
    // The hotel itself still stands. A nightly price typed for the same arrival carries over; otherwise it must be checked again.
    const perNight = !rooms && d.checkin === h.checkin ? h.perNight : null
    r.selections.hotels![i] = { ...h, ...d, perNight, total: perNight && perNight * nights(d.checkin, d.checkout), bookingUrl: hotelLink(h.name, at[+i].name, { ...d, adults: r.config.adults, childrenAges: r.config.childrenAges, rooms: r.config.rooms, currency: r.config.currency }) }
  }
  return save(userId, r, true)
}

const record = async (userId: string, kind: 'hotel' | 'flight', params: object, offers: (HotelOffer | FlightOffer)[]) => {
  const sid = randomUUID()
  await query(`INSERT INTO ${kind}_searches (id,user_id,params) VALUES ($1,$2,$3)`, [sid, userId, JSON.stringify(params)])
  for (const o of offers) {
    await query('INSERT INTO price_records VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [randomUUID(), sid, kind, o.provider, o.offerId, o.total, o.currency, o.status, JSON.stringify(o), o.retrievedAt, o.expiresAt])
    if ('providerHotelId' in o) await query('INSERT INTO hotels VALUES ($1,$2,$3,$4,now()) ON CONFLICT (provider,provider_id) DO UPDATE SET name=$3, data=$4, updated_at=now()',
      [o.provider, o.providerHotelId, o.name, JSON.stringify({ address: o.address, lat: o.lat, lng: o.lng, stars: o.stars })])
  }
}

export const hotelSearchSchema = z.object({
  cityId: z.number().int(), checkin: date, checkout: date, adults: z.number().int().min(1).max(9), childrenAges: z.array(z.number().int().min(0).max(17)).max(6).default([]),
  rooms: z.number().int().min(1).max(5).default(1), currency: currency.default('USD'), nationality: z.string().regex(/^[A-Z]{2}$/).default('US'),
  tripId: z.uuid().optional(), key: z.string().max(10).optional(), hotelIds: z.array(z.string().max(60)).max(5).optional(),
})
export async function hotelSearch(userId: string, q: z.infer<typeof hotelSearchSchema>) {
  const at = await placeById(q.cityId)
  if (!at) throw new AppError('invalid', 'Unknown place.')
  if (q.tripId) await row(userId, q.tripId)
  let note: string | undefined
  if (hotelsReady()) {
    const offers = await searchHotels({ ...q, at }).catch((e) => { if (e instanceof AppError) return e; throw e })
    if (!(offers instanceof AppError) && offers.length) { await record(userId, 'hotel', q, offers); return { priced: true as const, offers } }
    note = offers instanceof AppError ? `The price provider did not answer (${offers.message}) These are mapped places without prices.` : `The price provider has no rooms in ${at.name} for these dates. These are mapped places without prices.`
  }
  const centre = isWide(at) ? at : heart(at, await nearby(at, 'sight', 12000, 60).catch(() => []))
  // No price: real places from OpenStreetMap, each linking to a site that has the live rate. Remote areas look further out.
  let got: Place[] | null = null, km = 0
  for (const r of isWide(at) ? [25, 50] : [8, 25, 50]) {
    const found = await nearby(centre, 'hotel', r * 1000, 250).catch((e) => { if (e instanceof AppError) return null; throw e })
    if (found) { got = found; km = r }
    if (!found || found.length) break
  }
  const full = [at.name, where(at)].filter(Boolean).join(', '), town = biggestNear(at, 20)
  return { priced: false as const, note, mapDown: !got, km, places: (got ?? []).map((p) => ({ ...p, km: haversineKm(centre, p), bookingUrl: hotelLink(p.name, full, q) })), cityUrl: hotelLink('', full, q),
    links: stayLinks(full, q), nearTown: !got?.length && town && town.id !== at.id ? { id: town.id, name: town.name, km: Math.round(haversineKm(at, town)) } : undefined }
}

export const flightSearchSchema = z.object({
  from: iata, to: iata, depart: date, return: date.optional(), adults: z.number().int().min(1).max(9), childrenAges: z.array(z.number().int().min(0).max(17)).max(6).default([]),
  cabin: z.enum(['economy', 'premium_economy', 'business', 'first']).default('economy'), tripId: z.uuid().optional(), key: slot.optional(),
})
export async function flightSearch(userId: string, q: z.infer<typeof flightSearchSchema>) {
  if (q.tripId) await row(userId, q.tripId)
  if (!flightsReady()) {
    const a = airport(q.from), b = airport(q.to)
    if (!a || !b) throw new AppError('invalid', 'Unknown airport.')
    const km = haversineKm(a, b)
    // Great-circle distance is exact; the time is an estimate (see airMinutes).
    return { priced: false as const, from: a, to: b, km: Math.round(km), minutes: airMinutes(km), links: flightLinks(q as FlightQuery) }
  }
  const offers = await searchFlights(q as FlightQuery)
  await record(userId, 'flight', q, offers)
  return { priced: true as const, offers }
}
