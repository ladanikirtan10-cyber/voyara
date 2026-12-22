import type { Day, FlightOffer, HotelOffer, PriceStatus, Stay, Style, TripConfig } from './types'

// Pure, deterministic money maths. No language model output reaches a number here.

export const CATEGORIES = {
  international_flights: 'International flights', domestic_flights: 'Domestic flights', hotels: 'Hotels', food: 'Food and restaurants',
  local_transport: 'Local transportation', intercity_transport: 'Intercity transportation', attractions: 'Attraction tickets',
  activities: 'Activities and experiences', visa: 'Visa fees', insurance: 'Travel insurance', sim: 'SIM / eSIM', shopping: 'Shopping', misc: 'Miscellaneous',
} as const
export type Category = keyof typeof CATEGORIES
export type Allowances = Partial<Record<Category, number>> // whole party, in trip currency
export type Selections = { hotels?: Record<string, HotelOffer | Stay>; flights?: { international?: FlightOffer; domestic?: FlightOffer } }

export const isStay = (h: HotelOffer | Stay): h is Stay => 'placeId' in h

export type Line = { category: Category; label: string; amount: number | null; status: PriceStatus; basis: string }
export type Budget = {
  currency: string; lines: Line[]; total: number; perPerson: number; perDay: number; travellers: number; days: number
  byStatus: Record<PriceStatus, number>; taxesAndFees: number; missing: string[]; cap?: number; remaining?: number; fxNote?: string
}
export type Saving = { id: string; label: string; saves: number; how: string; action?: { type: 'hotel' | 'flight'; key: string; offerId: string } | { type: 'allowance'; category: Category; amount: number } }

/** Planning assumptions in USD, per person per day unless noted. Editable by the traveller; shown as estimates. */
export const ASSUMPTIONS: Record<Style, { food: number; local: number; misc: number; insurance: number; simPerAdult: number; perKm: number }> = {
  budget: { food: 20, local: 8, misc: 5, insurance: 3, simPerAdult: 12, perKm: 0.08 },
  premium: { food: 45, local: 20, misc: 10, insurance: 5, simPerAdult: 18, perKm: 0.14 },
  luxury: { food: 110, local: 50, misc: 25, insurance: 9, simPerAdult: 25, perKm: 0.25 },
}
const CHILD_SHARE = 0.6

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

export function computeBudget(c: TripConfig, days: Day[], sel: Selections, allow: Allowances, rates: Record<string, number> | null, now = Date.now()): Budget {
  const people = c.adults + c.childrenAges.length
  const share = c.adults + c.childrenAges.length * CHILD_SHARE
  const n = days.length, a = ASSUMPTIONS[c.style]
  const lines: Line[] = []
  let taxes = 0
  const add = (category: Category, amount: number | null, status: PriceStatus, basis: string, label: string = CATEGORIES[category]) =>
    lines.push({ category, label, amount: amount == null ? null : round2(amount), status: amount == null ? 'unknown' : status, basis })
  const est = (cat: Category, usd: number, basis: string) => {
    if (allow[cat] != null) return add(cat, allow[cat]!, 'user_entered', 'Your allowance')
    const v = convert(usd, 'USD', c.currency, rates)
    add(cat, v, 'estimate', v == null ? 'Exchange rate unavailable, so this estimate is left out' : basis)
  }
  const quote = (cat: Category, o: HotelOffer | FlightOffer, extra: number, label: string, what: string) => {
    const v = convert(o.total + extra, o.currency, c.currency, rates)
    const tax = 'tax' in o ? o.tax : 'taxesExcluded' in o ? (o.taxesIncluded ?? 0) + o.taxesExcluded : 0
    if (tax && v != null) taxes += convert(tax, o.currency, c.currency, rates) ?? 0
    const stale = Date.parse(o.expiresAt) < now
    add(cat, v, stale ? 'estimate' : o.status,
      v == null ? `No ${o.currency} exchange rate available` : `${what}, ${o.provider}${o.status === 'test_quote' ? ' TEST data' : ''}, ${stale ? 'quote expired, refresh to confirm' : `quoted ${o.retrievedAt.slice(0, 16).replace('T', ' ')} UTC`}`, label)
  }

  for (const [cat, key] of [['international_flights', 'international'], ['domestic_flights', 'domestic']] as const) {
    const f = sel.flights?.[key]
    if (f) quote(cat, f, 0, CATEGORIES[cat], f.airline)
    else if (allow[cat] != null) add(cat, allow[cat]!, 'user_entered', 'Your allowance')
    else if (key === 'international') add(cat, null, 'unknown', 'No flight selected')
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

  est('food', a.food * share * n, `Planning assumption: ${a.food} USD per adult per day`)
  est('local_transport', a.local * share * n, `Planning assumption: ${a.local} USD per adult per day`)
  const km = days.flatMap((d) => d.activities).filter((x) => isRoadLeg(x)).reduce((s, x) => s + x.travel!.km, 0)
  if (km > 0 || allow.intercity_transport != null) est('intercity_transport', km * a.perKm * share, `Planning assumption: ${Math.round(km)} km at ${a.perKm} USD per person per km`)

  const crossings = days.flatMap((d) => d.activities).filter((x) => x.type === 'transfer' && x.travel && !x.travel.minutes)
  if (crossings.length && !sel.flights?.domestic && allow.domestic_flights == null && allow.intercity_transport == null)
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
    currency: c.currency, lines, total, travellers: people, days: n, perPerson: round2(total / people), perDay: round2(total / Math.max(1, n)),
    byStatus, taxesAndFees: round2(taxes), missing: lines.filter((l) => l.amount == null).map((l) => l.label),
    cap: c.budget, remaining: c.budget != null ? round2(c.budget - total) : undefined,
    fxNote: rates ? undefined : 'Exchange rates are unavailable, so amounts in other currencies are left out.',
  }
}
const isRoadLeg = (x: Day['activities'][number]) => x.type === 'transfer' && !!x.travel && x.travel.minutes > 0

/** Practical savings, largest first. Hotels are only swapped for one rated at most 0.5 lower. */
export function savings(b: Budget, c: TripConfig, sel: Selections, alt: { hotels: Record<string, HotelOffer[]>; flights: { key: 'international' | 'domestic'; offers: FlightOffer[] }[] }, rates: Record<string, number> | null): Saving[] {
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
  trim('local_transport', 0.25, 'Use public transport for trips within the city')
  return out.sort((x, y) => y.saves - x.saves)
}
