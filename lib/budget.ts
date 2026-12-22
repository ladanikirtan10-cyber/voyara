import { isStay } from './pure'
import type { Prices } from './prices'
import { homeAirport, type Journey, transferKm } from './journeys'
import type { Day, FlightOffer, HotelOffer, PriceStatus, Stay, Style, TripConfig } from './types'

// Pure, deterministic money maths. No language model output reaches a number here.

export const CATEGORIES = {
  international_flights: 'International flights', domestic_flights: 'Domestic flights', hotels: 'Hotels', food: 'Food and restaurants',
  local_transport: 'Local transportation', intercity_transport: 'Intercity transportation', attractions: 'Attraction tickets',
  activities: 'Activities and experiences', visa: 'Visa fees', insurance: 'Travel insurance', sim: 'SIM / eSIM', shopping: 'Shopping', misc: 'Miscellaneous',
} as const
export type Category = keyof typeof CATEGORIES
export type Allowances = Partial<Record<Category, number>> // whole party, in trip currency
export type Selections = { hotels?: Record<string, HotelOffer | Stay>; flights?: Record<string, FlightOffer>; fares?: Record<string, Fare> }
/** What the traveller found and typed in for one journey, for everyone together. */
export type Fare = { sig: string; total: number; currency: string }

export { isStay }

export type Line = { category: Category; label: string; amount: number | null; status: PriceStatus; basis: string; journey?: string }
export type Budget = {
  currency: string; lines: Line[]; total: number; perPerson: number; perDay: number; travellers: number; days: number
  byStatus: Record<PriceStatus, number>; taxesAndFees: number; missing: string[]; prices: Prices; cap?: number; remaining?: number; fxNote?: string
}
export type Saving = { id: string; label: string; saves: number; how: string; action?: { type: 'hotel' | 'flight'; key: string; offerId: string } | { type: 'allowance'; category: Category; amount: number } | { type: 'transport'; transport: 'public' } }

/** Planning assumptions in USD at United States prices, per person per day unless noted. Food, getting about and extras are scaled to
 * the price level of the countries visited; insurance, SIM cards and rental cars are not. Editable by the traveller; shown as estimates. */
export const ASSUMPTIONS: Record<Style, { food: number; local: number; misc: number; insurance: number; simPerAdult: number; perKm: number }> = {
  budget: { food: 34, local: 13, misc: 8, insurance: 3, simPerAdult: 12, perKm: 0.12 },
  premium: { food: 75, local: 30, misc: 16, insurance: 5, simPerAdult: 18, perKm: 0.2 },
  luxury: { food: 180, local: 80, misc: 40, insurance: 9, simPerAdult: 25, perKm: 0.35 },
}
const CHILD_SHARE = 0.6
/** Getting about, in USD. Public transport is per person; taxis and rental cars are per car of up to four. */
export const CARS: Record<'taxi' | 'car', { day: Record<Style, number>; perKm: number; what: string }> = {
  taxi: { day: { budget: 45, premium: 75, luxury: 140 }, perKm: 1.4, what: 'taxi' },
  car: { day: { budget: 40, premium: 60, luxury: 110 }, perKm: 0.12, what: 'rental car' },
}
export function gettingAbout(c: TripConfig, days: number, transferKm: number, roadKm: number, factor = 1) {
  const s = ASSUMPTIONS[c.style], a = { local: Math.round(s.local * factor), perKm: round2(s.perKm * factor) }, share = c.adults + c.childrenAges.length * CHILD_SHARE, way = c.transport ?? 'public'
  const extra = transferKm ? `, plus ${transferKm} km to and from airports` : ''
  if (way === 'public') return { local: a.local * share * days + transferKm * a.perKm * share, localBasis: `${a.local} USD per adult per day${extra}`, road: roadKm * a.perKm * share, roadBasis: `${Math.round(roadKm)} km at ${a.perKm} USD per person per km` }
  const base = CARS[way], f = way === 'taxi' ? factor : 1, v = { ...base, day: Math.round(base.day[c.style] * f), perKm: round2(base.perKm * f) }, cars = Math.ceil((c.adults + c.childrenAges.length) / 4), n = cars > 1 ? `${cars} ${v.what}s` : `a ${v.what}`
  return { local: v.day * cars * days + transferKm * v.perKm * cars, localBasis: `${n} at ${v.day} USD a day${cars > 1 ? ' each' : ''}${extra}`, road: roadKm * v.perKm * cars, roadBasis: `${Math.round(roadKm)} km by ${n} at ${v.perKm} USD per km${way === 'car' ? ' for fuel and tolls' : ''}` }
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** `rates` = units of X per 1 unit of trip currency. */
export function convert(amount: number, from: string, to: string, rates: Record<string, number> | null): number | null {
  if (from === to) return amount
  const r = rates?.[from]
  return r ? amount / r : null
}

export function parseFee(fee?: string): { amount: number; currency: string } | 'free' | null {
  if (!fee) return null
  if (fee === 'Free') return 'free'
  const m = fee.match(/^\s*(\d+(?:[.,]\d{1,2})?)\s*([A-Z]{3})\s*$/) ?? fee.match(/^\s*([A-Z]{3})\s*(\d+(?:[.,]\d{1,2})?)\s*$/)?.map((v, i, a) => (i === 1 ? a[2] : i === 2 ? a[1] : v))
  return m ? { amount: +m[1].replace(',', '.'), currency: m[2] } : null
}

export function computeBudget(c: TripConfig, days: Day[], sel: Selections, allow: Allowances, rates: Record<string, number> | null, now = Date.now(), trips?: Journey[], prices: Prices = { factor: 1, note: '' }): Budget {
  const people = c.adults + c.childrenAges.length
  const share = c.adults + c.childrenAges.length * CHILD_SHARE
  const n = days.length, base = ASSUMPTIONS[c.style], a = { ...base, food: Math.round(base.food * prices.factor), misc: Math.round(base.misc * prices.factor) }
  const lines: Line[] = []
  let taxes = 0
  const add = (category: Category, amount: number | null, status: PriceStatus, basis: string, label: string = CATEGORIES[category], journey?: string) =>
    lines.push({ category, label, journey, amount: amount == null ? null : round2(amount), status: amount == null ? 'unknown' : status, basis })
  const est = (cat: Category, usd: number, basis: string) => {
    if (allow[cat] != null) return add(cat, allow[cat]!, 'user_entered', 'Your allowance')
    const v = convert(usd, 'USD', c.currency, rates)
    add(cat, v, 'estimate', v == null ? 'Exchange rate unavailable, so this estimate is left out' : basis)
  }
  const quote = (cat: Category, o: HotelOffer | FlightOffer, extra: number, label: string, what: string, journey?: string) => {
    const v = convert(o.total + extra, o.currency, c.currency, rates)
    const tax = 'tax' in o ? o.tax : 'taxesExcluded' in o ? (o.taxesIncluded ?? 0) + o.taxesExcluded : 0
    if (tax && v != null) taxes += convert(tax, o.currency, c.currency, rates) ?? 0
    const stale = Date.parse(o.expiresAt) < now
    add(cat, v, stale ? 'estimate' : o.status,
      v == null ? `No ${o.currency} exchange rate available` : `${what}, ${o.provider}${o.status === 'test_quote' ? ' TEST data' : ''}, ${stale ? 'quote expired, refresh to confirm' : `quoted ${o.retrievedAt.slice(0, 16).replace('T', ' ')} UTC`}`, label, journey)
  }

  for (const [cat, key] of [['international_flights', 'international'], ['domestic_flights', 'domestic']] as const) {
    const f = sel.flights?.[key]
    if (f) quote(cat, f, 0, CATEGORIES[cat], f.airline)
    else if (allow[cat] != null) add(cat, allow[cat]!, 'user_entered', 'Your allowance')
    else if (!trips) { if (key === 'international') add(cat, null, 'unknown', 'No flight selected') }
    else if (key === 'international' && !homeKnown(c)) add(cat, null, 'unknown', 'Say where you leave from to see the flights this trip needs', 'Flights from home')
    if (f || allow[cat] != null) continue
    for (const j of trips?.filter((x) => x.key === key) ?? []) {
      const offer = sel.flights?.[j.id], fare = sel.fares?.[j.id], label = `${j.from ? 'Flight' : 'Boat or flight'}: ${j.title}`
      if (offer) quote(cat, offer, 0, label, offer.airline, j.id)
      else if (fare?.sig === j.sig) add(cat, convert(fare.total, fare.currency, c.currency, rates), 'user_entered', 'The fare you entered, for everyone', label, j.id)
      else add(cat, null, 'unknown', `${j.km.toLocaleString('en')} km. ${fare ? 'The fare you entered was for other dates or travellers' : 'Add the fare you find'}`, label, j.id)
    }
  }
  if (allow.hotels != null && !Object.keys(sel.hotels ?? {}).length) add('hotels', allow.hotels, 'user_entered', 'Your allowance')
  else c.stops.forEach((s, i) => {
    if (!s.nights) return
    const city = days.find((d) => d.cityId === s.cityId)?.cityName ?? 'stop'
    const h = sel.hotels?.[i]
    if (h && isStay(h)) add('hotels', h.total == null ? null : convert(h.total, h.currency, c.currency, rates), 'user_entered', h.total == null ? `Chosen for ${s.nights} night${s.nights > 1 ? 's' : ''}. Add the price you find` : `${s.nights} night${s.nights > 1 ? 's' : ''}, at the price you entered`, h.name)
    else if (h) quote('hotels', h, h.taxesExcluded, h.name, `${s.nights} nights in ${city}`)
    else add('hotels', null, 'unknown', `No hotel selected for ${s.nights} night${s.nights > 1 ? 's' : ''}`, `Hotel in ${city}`)
  })

  est('food', a.food * share * n, `Planning assumption: ${a.food} USD per adult per day${prices.note}`)
  const km = days.flatMap((d) => d.activities).filter((x) => isRoadLeg(x)).reduce((s, x) => s + x.travel!.km, 0)
  const about = gettingAbout(c, n, trips ? transferKm(trips) : 0, km, prices.factor)
  est('local_transport', about.local, `Planning assumption: ${about.localBasis}`)
  if (km > 0 || allow.intercity_transport != null) est('intercity_transport', about.road, `Planning assumption: ${about.roadBasis}`)

  const crossings = days.flatMap((d) => d.activities).filter((x) => x.type === 'transfer' && x.travel && !x.travel.minutes)
  if (!trips && crossings.length && !sel.flights?.domestic && allow.domestic_flights == null && allow.intercity_transport == null)
    add('domestic_flights', null, 'unknown', `${crossings.length} journey${crossings.length > 1 ? 's' : ''} between stops need${crossings.length > 1 ? '' : 's'} a flight or boat. Add the fare you find`, 'Flights or boats between stops')

  const sights = days.flatMap((d) => d.activities).filter((x) => x.type === 'sight' && x.place)
  if (allow.attractions != null) add('attractions', allow.attractions, 'user_entered', 'Your allowance')
  else if (sights.length) {
    let sum = 0, known = 0
    for (const s of sights) {
      const f = parseFee(s.place!.fee)
      if (f === 'free') known++
      else if (f) { const v = convert(f.amount * people, f.currency, c.currency, rates); if (v != null) { sum += v; known++ } }
    }
    add('attractions', known ? sum : null, 'estimate', `${known} of ${sights.length} attractions publish a fee${known < sights.length ? '. Set an allowance to cover the rest' : ''}`)
  }
  for (const cat of ['activities', 'visa', 'shopping'] as const)
    add(cat, allow[cat] ?? null, 'user_entered', allow[cat] != null ? 'Your allowance' : cat === 'visa' ? 'Check the official source, then enter the fee' : 'No allowance set')
  est('insurance', a.insurance * people * n, `Planning assumption: ${a.insurance} USD per person per day`)
  est('sim', a.simPerAdult * c.adults, `Planning assumption: ${a.simPerAdult} USD per adult`)
  est('misc', a.misc * share * n, `Planning assumption: ${a.misc} USD per adult per day`)

  const total = round2(lines.reduce((s, l) => s + (l.amount ?? 0), 0))
  const byStatus = { confirmed: 0, live_quote: 0, test_quote: 0, estimate: 0, user_entered: 0, unknown: 0 } as Record<PriceStatus, number>
  for (const l of lines) byStatus[l.status] = round2(byStatus[l.status] + (l.amount ?? 0))
  return {
    currency: c.currency, lines, prices, total, travellers: people, days: n, perPerson: round2(total / people), perDay: round2(total / Math.max(1, n)),
    byStatus, taxesAndFees: round2(taxes), missing: lines.filter((l) => l.amount == null).map((l) => l.label),
    cap: c.budget, remaining: c.budget != null ? round2(c.budget - total) : undefined,
    fxNote: rates ? undefined : 'Exchange rates are unavailable, so amounts in other currencies are left out.',
  }
}
const homeKnown = (c: TripConfig) => !!homeAirport(c)
const isRoadLeg = (x: Day['activities'][number]) => x.type === 'transfer' && !!x.travel && x.travel.minutes > 0

/** Practical savings, largest first. Hotels are only swapped for one rated at most 0.5 lower. */
export function savings(b: Budget, c: TripConfig, sel: Selections, alt: { hotels: Record<string, HotelOffer[]>; flights: { key: string; offers: FlightOffer[] }[] }, rates: Record<string, number> | null): Saving[] {
  const out: Saving[] = []
  const inTrip = (o: { total: number; currency: string; taxesExcluded?: number }) => convert(o.total + (o.taxesExcluded ?? 0), o.currency, c.currency, rates)
  for (const [i, h] of Object.entries(sel.hotels ?? {})) {
    if (isStay(h)) continue
    const cur = inTrip(h)
    const best = (alt.hotels[i] ?? []).filter((o) => (o.rating ?? 0) >= (h.rating ?? 0) - 0.5 && o.checkin === h.checkin && o.checkout === h.checkout)
      .map((o) => ({ o, v: inTrip(o) })).filter((x) => x.v != null && cur != null && x.v < cur * 0.95).sort((x, y) => x.v! - y.v!)[0]
    if (best) out.push({ id: `hotel-${i}`, label: `Switch ${h.name} to ${best.o.name}`, saves: round2(cur! - best.v!), how: `Guest rating ${best.o.rating ?? 'n/a'} instead of ${h.rating ?? 'n/a'}, same dates`, action: { type: 'hotel', key: i, offerId: best.o.offerId } })
  }
  for (const { key, offers } of alt.flights) {
    const f = sel.flights?.[key], cur = f && inTrip(f)
    if (cur == null) continue
    const best = offers.map((o) => ({ o, v: inTrip(o) })).filter((x) => x.v != null && x.v < cur * 0.95).sort((x, y) => x.v! - y.v!)[0]
    if (best) out.push({ id: `flight-${key}`, label: `Take ${best.o.airline} instead`, saves: round2(cur - best.v!), how: `${best.o.slices.map((s) => (s.stops ? `${s.stops} stop` : 'nonstop')).join(' / ')}`, action: { type: 'flight', key, offerId: best.o.offerId } })
  }
  const trim = (cat: Category, pct: number, how: string) => {
    const l = b.lines.find((x) => x.category === cat)
    if (l?.amount) out.push({ id: `trim-${cat}`, label: `Trim ${l.label.toLowerCase()} by ${pct * 100}%`, saves: round2(l.amount * pct), how, action: { type: 'allowance', category: cat, amount: round2(l.amount * (1 - pct)) } })
  }
  trim('shopping', 0.3, 'Leaves the itinerary untouched')
  if (c.style !== 'budget') trim('food', 0.2, 'Swap a few restaurant dinners for local eateries')
  if (c.transport && c.transport !== 'public') {
    // The same arithmetic as the budget lines, run for the other way of getting about.
    const at = (cat: Category) => b.lines.find((l) => l.category === cat && l.status === 'estimate')?.amount ?? 0
    const km = (s: string) => +(s.match(/([\d]+) km/)?.[1] ?? 0), basis = (cat: Category) => b.lines.find((l) => l.category === cat)?.basis ?? ''
    const other = gettingAbout({ ...c, transport: 'public' }, b.days, km(basis('local_transport')), km(basis('intercity_transport')), b.prices.factor)
    const now = at('local_transport') + at('intercity_transport'), then = convert((at('local_transport') ? other.local : 0) + (at('intercity_transport') ? other.road : 0), 'USD', c.currency, rates)
    if (then != null && now > then) out.push({ id: 'transport', label: 'Use public transport', saves: round2(now - then), how: `Instead of ${c.transport === 'car' ? 'a rental car' : 'taxis'}. Days are replanned with time for waiting`, action: { type: 'transport', transport: 'public' } })
  }
  return out.sort((x, y) => y.saves - x.saves)
}
