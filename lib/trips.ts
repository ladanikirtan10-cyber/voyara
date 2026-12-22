import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { type Allowances, type Category, CATEGORIES, computeBudget, isStay, savings, type Selections } from './budget'
import { query } from './db'
import { AppError } from './errors'
import { airport, city, country, haversineKm } from './geo'
import { flightLinks, hotelLink } from './links'
import { LANDMARKS } from './landmarks'
import { addDays, plan, straightLine, type Travel } from './planner'
import { flightsReady, searchFlights, type FlightQuery } from './providers/flights'
import { rates } from './providers/fx'
import { hotelsReady, nights, searchHotels } from './providers/hotels'
import { nearby } from './providers/osm'
import { table } from './providers/routing'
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
const patchSchema = z.object(Object.fromEntries(Object.entries(configSchema.shape).map(([k, s]) => [k, (s instanceof z.ZodDefault ? s.unwrap() as z.ZodType : s).optional()]))) as unknown as z.ZodType<Partial<TripConfig>>

type Pool = Record<string, Place[]>
type Row = { id: string; title: string; config: TripConfig; places: Pool; allowances: Allowances; selections: Selections; updated_at: string }

async function row(userId: string, id: string): Promise<Row> {
  if (!z.uuid().safeParse(id).success) throw new AppError('not_found', 'Trip not found.', 404)
  const [r] = await query<Row>('SELECT * FROM trips WHERE id=$1 AND user_id=$2', [id, userId])
  if (!r) throw new AppError('not_found', 'Trip not found.', 404)
  return r
}

const stopCities = (c: TripConfig): City[] => c.stops.map((s) => {
  const x = city(s.cityId)
  if (!x) throw new AppError('invalid', `Unknown city ${s.cityId}.`)
  return x
})

/** Curated landmarks plus OpenStreetMap places for a city. A failing source is reported, not hidden. */
async function poolFor(c: City, warnings: string[]): Promise<Place[]> {
  const marks: Place[] = LANDMARKS.filter((l) => !l.viewOnly && l.country === c.country && haversineKm(l, c) < 160)
  const got = await Promise.allSettled([nearby(c, 'sight', 12000, 60), nearby(c, 'restaurant', 5000, 150)])
  if (got.some((g) => g.status === 'rejected')) warnings.push(`OpenStreetMap did not answer for ${c.name}, so suggestions there are limited to our landmark index.`)
  const osm = got.flatMap((g) => (g.status === 'fulfilled' ? g.value : []))
  return [...marks, ...osm.filter((p) => !marks.some((m) => haversineKm(m, p) < 0.25 && p.kind === 'sight'))]
}

/** Road matrix for the places most likely to be scheduled; anything else falls back to a labelled estimate. */
async function travelFor(cities: City[], pool: Pool): Promise<Travel> {
  const maps = await Promise.all(cities.map(async (c) => {
    const pts: LatLng[] = [c, ...(pool[c.id] ?? []).filter((p) => p.kind === 'sight').slice(0, 60)]
    const t = await table(pts).catch(() => null)
    return t && { t, idx: new Map(pts.map((p, i) => [`${p.lat},${p.lng}`, i])) }
  }))
  const inter = cities.length > 1 ? await table(cities).catch(() => null) : null
  if (inter) maps.push({ t: inter, idx: new Map(cities.map((p, i) => [`${p.lat},${p.lng}`, i])) })
  return (a, b) => {
    for (const m of maps) {
      const i = m?.idx.get(`${a.lat},${a.lng}`), j = m?.idx.get(`${b.lat},${b.lng}`)
      if (m && i != null && j != null && m.t.minutes[i]?.[j] != null) return { km: m.t.km[i][j], minutes: m.t.km[i][j] < 0.2 ? 0 : Math.ceil(m.t.minutes[i][j]), basis: 'routed' }
    }
    return straightLine(a, b)
  }
}

async function replan(id: string, c: TripConfig, pool: Pool) {
  const cities = stopCities(c)
  const days = plan(c, cities, pool, await travelFor(cities, pool))
  await query('DELETE FROM itinerary_days WHERE trip_id=$1', [id])
  for (const d of days) {
    await query('INSERT INTO itinerary_days VALUES ($1,$2,$3,$4,$5,$6)', [id, d.index, d.date, d.cityId, d.cityName, d.kind])
    for (const [i, a] of d.activities.entries()) await query('INSERT INTO activities VALUES ($1,$2,$3,$4)', [id, d.index, i, JSON.stringify(a)])
  }
}

export async function createTrip(userId: string, input: unknown, title?: string) {
  const c = configSchema.parse(input) as TripConfig
  if (c.startDate < new Date().toISOString().slice(0, 10)) throw new AppError('invalid', 'The start date is in the past.')
  const cities = stopCities(c), warnings: string[] = [], pool: Pool = {}
  for (const x of cities) pool[x.id] ??= await poolFor(x, warnings)
  for (const x of cities) {
    const k = country(x.country)!
    await query('INSERT INTO destinations VALUES ($1,$2) ON CONFLICT DO NOTHING', [k.code, k.name])
    await query('INSERT INTO cities VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [x.id, x.country, x.name, x.lat, x.lng])
  }
  const id = randomUUID()
  await query('INSERT INTO trips (id,user_id,title,config,places) VALUES ($1,$2,$3,$4,$5)', [id, userId, title?.slice(0, 120) || [...new Set(cities.map((x) => x.name))].join(', '), JSON.stringify(c), JSON.stringify(pool)])
  await replan(id, c, pool)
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
  const ds = await query('SELECT idx, to_char(date, \'YYYY-MM-DD\') AS date, city_id, city_name, kind FROM itinerary_days WHERE trip_id=$1 ORDER BY idx', [id])
  const as = await query('SELECT day_idx, data FROM activities WHERE trip_id=$1 ORDER BY day_idx, position', [id])
  const days: Day[] = ds.map((d) => ({ index: d.idx, date: d.date, cityId: d.city_id, cityName: d.city_name, kind: d.kind, activities: as.filter((a) => a.day_idx === d.idx).map((a) => a.data) }))
  const fx = await rates(r.config.currency).catch(() => null)
  const budget = computeBudget(r.config, days, r.selections, r.allowances, fx?.rates ?? null)
  const hotels: Record<string, HotelOffer[]> = {}
  for (const i of Object.keys(r.selections.hotels ?? {})) hotels[i] = await latestOffers<HotelOffer>(userId, 'hotel', id, i)
  const flights = await Promise.all((['international', 'domestic'] as const).map(async (key) => ({ key, offers: r.selections.flights?.[key] ? await latestOffers<FlightOffer>(userId, 'flight', id, key) : [] })))
  const dates = stopDates(r.config)
  const cities = stopCities(r.config)
  const placed = new Set(days.flatMap((d) => d.activities.flatMap((a) => a.place?.id ?? [])))
  const pool = Object.values(r.places).flat()
  return {
    id, title: r.title, config: r.config, days, selections: r.selections, allowances: r.allowances, budget, fx: fx && { date: fx.date, source: fx.source },
    savings: savings(budget, r.config, r.selections, { hotels, flights }, fx?.rates ?? null),
    stops: r.config.stops.map((s, i) => ({ ...s, ...dates[i], name: cities[i].name, country: cities[i].country, lat: cities[i].lat, lng: cities[i].lng })),
    unscheduled: pool.filter((p) => r.config.include.includes(p.id) && !placed.has(p.id)).map((p) => p.name),
  }
}
export type Trip = Awaited<ReturnType<typeof getTrip>>

export const listTrips = (userId: string) =>
  query(`SELECT t.id, t.title, t.config->>'startDate' AS "startDate", t.updated_at, (SELECT count(*)::int FROM itinerary_days d WHERE d.trip_id=t.id) AS days,
    (SELECT total FROM budget_breakdowns b WHERE b.trip_id=t.id ORDER BY computed_at DESC LIMIT 1) AS total, t.config->>'currency' AS currency, t.config->'stops' AS stops FROM trips t WHERE user_id=$1 ORDER BY updated_at DESC`, [userId])

export const deleteTrip = async (userId: string, id: string) => { await row(userId, id); await query('DELETE FROM trips WHERE id=$1', [id]); return { ok: true } }

async function save(userId: string, r: Row, replanNeeded: boolean) {
  await query('UPDATE trips SET title=$2, config=$3, places=$4, allowances=$5, selections=$6, updated_at=now() WHERE id=$1',
    [r.id, r.title, JSON.stringify(r.config), JSON.stringify(r.places), JSON.stringify(r.allowances), JSON.stringify(r.selections)])
  if (replanNeeded) await replan(r.id, r.config, r.places)
  const t = await getTrip(userId, r.id)
  await query('INSERT INTO budget_breakdowns (trip_id,currency,total,data) VALUES ($1,$2,$3,$4)', [r.id, t.budget.currency, t.budget.total, JSON.stringify(t.budget)])
  return t
}

const placeSchema = z.object({
  id: z.string().max(80), name: z.string().max(200), kind: z.enum(['sight', 'restaurant', 'hotel']), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180),
  category: z.string().max(40).optional(), openingHours: z.string().max(500).optional(), fee: z.string().max(100).optional(), website: z.url({ protocol: /^https?$/ }).max(500).optional().catch(undefined),
  cuisine: z.string().max(200).optional(), diet: z.string().max(100).optional(), visitMinutes: z.number().int().min(10).max(720).optional(), stars: z.number().int().min(1).max(7).optional(), address: z.string().max(200).optional(), source: z.string().max(80),
})

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('update'), patch: patchSchema }),
  z.object({ type: z.literal('rename'), title: z.string().min(1).max(120) }),
  z.object({ type: z.literal('addPlace'), place: placeSchema }),
  z.object({ type: z.literal('removePlace'), placeId: z.string().max(80) }),
  z.object({ type: z.literal('addDays'), cityId: z.number().int(), days: z.number().int().min(-10).max(10) }),
  z.object({ type: z.literal('setDayPace'), day: z.number().int().min(0).max(120), pace }),
  z.object({ type: z.literal('setAllowance'), category: z.enum(Object.keys(CATEGORIES) as [Category, ...Category[]]), amount: z.number().min(0).max(1e10).nullable() }),
  z.object({ type: z.literal('selectHotel'), stop: z.number().int().min(0).max(7), offerId: z.string().max(4000) }),
  z.object({ type: z.literal('chooseStay'), stop: z.number().int().min(0).max(7), place: placeSchema, perNight: z.number().positive().max(1e9).nullable() }),
  z.object({ type: z.literal('clearHotel'), stop: z.number().int().min(0).max(7) }),
  z.object({ type: z.literal('selectFlight'), key: z.enum(['international', 'domestic']), offerId: z.string().max(200) }),
  z.object({ type: z.literal('clearFlight'), key: z.enum(['international', 'domestic']) }),
])

export async function act(userId: string, id: string, a: z.infer<typeof actionSchema>): Promise<Trip> {
  const r = await row(userId, id)
  const c = r.config
  switch (a.type) {
    case 'rename': r.title = a.title; return save(userId, r, false)
    case 'setAllowance': if (a.amount == null) delete r.allowances[a.category]; else r.allowances[a.category] = a.amount; return save(userId, r, false)
    case 'update': {
      const next = configSchema.parse({ ...c, ...a.patch }) as TripConfig
      const from = r.config.currency
      if (next.currency !== from) {
        const fx = await rates(from).catch(() => null)
        const k = fx?.rates[next.currency]
        if (!k) throw new AppError('fx_unavailable', `No exchange rate from ${from} to ${next.currency} is available right now.`, 502)
        for (const key of Object.keys(r.allowances) as Category[]) r.allowances[key] = Math.round(r.allowances[key]! * k)
        if (next.budget && a.patch.budget == null) next.budget = Math.round(next.budget * k)
      }
      r.config = next
      const fresh: string[] = []
      for (const x of stopCities(next)) r.places[x.id] ??= await poolFor(x, fresh)
      break
    }
    case 'addPlace': {
      if (LANDMARKS.some((l) => l.id === a.place.id && l.viewOnly)) throw new AppError('view_only', `${a.place.name} is reached by a trek of several days, so Voyara cannot schedule it as a day visit.`)
      const near = stopCities(c).map((x) => ({ x, km: haversineKm(x, a.place) })).sort((p, q) => p.km - q.km)[0]
      if (near.km > 160) throw new AppError('too_far', `${a.place.name} is ${Math.round(near.km)} km from the nearest stop. Add a stop closer to it first.`)
      const pool = (r.places[near.x.id] ??= [])
      if (!pool.some((p) => p.id === a.place.id)) pool.push(a.place as Place)
      c.include = [...new Set([...c.include, a.place.id])]
      c.exclude = c.exclude.filter((x) => x !== a.place.id)
      break
    }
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
      return save(userId, r, false)
    }
    case 'chooseStay': {
      const s = stopDates(c)[a.stop], at = stopCities(c)[a.stop]
      if (!s) throw new AppError('invalid', 'No such stop.')
      if (haversineKm(at, a.place) > 60) throw new AppError('too_far', `${a.place.name} is too far from ${at.name}.`)
      const { id: placeId, name, lat, lng, address, stars } = a.place
      const stay: Stay = { placeId, name, lat, lng, address, stars, perNight: a.perNight, total: a.perNight && a.perNight * nights(s.checkin, s.checkout), currency: c.currency, status: 'user_entered', ...s, bookingUrl: hotelLink(name, at.name, { ...s, adults: c.adults, childrenAges: c.childrenAges, rooms: c.rooms, currency: c.currency }) }
      r.selections.hotels = { ...r.selections.hotels, [a.stop]: stay }
      return save(userId, r, false)
    }
    case 'clearHotel': delete r.selections.hotels?.[a.stop]; return save(userId, r, false)
    case 'selectFlight': {
      const o = (await latestOffers<FlightOffer>(userId, 'flight', id, a.key)).find((x) => x.offerId === a.offerId)
      if (!o) throw new AppError('expired', 'That offer is no longer in the latest search. Search again.', 409)
      r.selections.flights = { ...r.selections.flights, [a.key]: o }
      return save(userId, r, false)
    }
    case 'clearFlight': delete r.selections.flights?.[a.key]; return save(userId, r, false)
  }
  // A quote is only valid for the dates and party it was issued for.
  const dates = stopDates(r.config)
  for (const [i, h] of Object.entries(r.selections.hotels ?? {})) {
    const d = dates[+i]
    if (d?.checkin === h.checkin && d.checkout === h.checkout) continue
    if (!d || !isStay(h)) { delete r.selections.hotels![i]; continue }
    // The hotel itself still stands. A nightly price typed for the same arrival carries over; otherwise it must be checked again.
    const perNight = d.checkin === h.checkin ? h.perNight : null
    r.selections.hotels![i] = { ...h, ...d, perNight, total: perNight && perNight * nights(d.checkin, d.checkout), bookingUrl: hotelLink(h.name, stopCities(r.config)[+i].name, { ...d, adults: r.config.adults, childrenAges: r.config.childrenAges, rooms: r.config.rooms, currency: r.config.currency }) }
  }
  if (a.type === 'update' && (a.patch.adults || a.patch.childrenAges || a.patch.rooms || a.patch.startDate || a.patch.stops)) r.selections = {}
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
  const at = city(q.cityId)
  if (!at) throw new AppError('invalid', 'Unknown city.')
  if (q.tripId) await row(userId, q.tripId)
  if (!hotelsReady()) {
    // No price provider: real hotels from OpenStreetMap, each linking to a site that has the live rate.
    const got = await nearby(at, 'hotel', 8000, 150).catch((e) => { if (e instanceof AppError) return null; throw e })
    const places = got ?? []
    return { priced: false as const, mapDown: !got, places: places.map((p) => ({ ...p, bookingUrl: hotelLink(p.name, at.name, q) })), cityUrl: hotelLink('', at.name, q) }
  }
  const offers = await searchHotels({ ...q, at })
  await record(userId, 'hotel', q, offers)
  return { priced: true as const, offers }
}

export const flightSearchSchema = z.object({
  from: iata, to: iata, depart: date, return: date.optional(), adults: z.number().int().min(1).max(9), childrenAges: z.array(z.number().int().min(0).max(17)).max(6).default([]),
  cabin: z.enum(['economy', 'premium_economy', 'business', 'first']).default('economy'), tripId: z.uuid().optional(), key: z.enum(['international', 'domestic']).optional(),
})
export async function flightSearch(userId: string, q: z.infer<typeof flightSearchSchema>) {
  if (q.tripId) await row(userId, q.tripId)
  if (!flightsReady()) {
    const a = airport(q.from), b = airport(q.to)
    if (!a || !b) throw new AppError('invalid', 'Unknown airport.')
    const km = haversineKm(a, b)
    // Great-circle distance is exact; time assumes 830 km/h cruise plus 40 minutes for climb, descent and taxi.
    return { priced: false as const, from: a, to: b, km: Math.round(km), minutes: Math.round((km / 830) * 60 + 40), links: flightLinks(q as FlightQuery) }
  }
  const offers = await searchFlights(q as FlightQuery)
  await record(userId, 'flight', q, offers)
  return { priced: true as const, offers }
}
