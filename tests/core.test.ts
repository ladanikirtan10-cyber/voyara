import { describe, expect, it } from 'vitest'
import { computeBudget, convert, parseFee, savings } from '@/lib/budget'
import { findCity, haversineKm, search, searchAirports } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
import { addDays, isOpen, plan } from '@/lib/planner'
import { occupancies, parseRates } from '@/lib/providers/hotels'
import { parseOffers } from '@/lib/providers/flights'
import { toPlace } from '@/lib/providers/osm'
import { parseSections } from '@/lib/providers/wiki'
import type { HotelOffer, Place, TripConfig } from '@/lib/types'

const tokyo = findCity('Tokyo', 'JP')!, kyoto = findCity('Kyoto', 'JP')!
const cfg = (p: Partial<TripConfig> = {}): TripConfig => ({ startDate: '2027-04-05', stops: [{ cityId: tokyo.id, nights: 3 }, { cityId: kyoto.id, nights: 2 }], adults: 2, childrenAges: [], rooms: 1, currency: 'USD', style: 'premium', pace: 'balanced', interests: ['history'], include: [], exclude: [], dayPace: {}, ...p })
const pool = { [tokyo.id]: LANDMARKS.filter((l) => l.city === 'Tokyo') as Place[], [kyoto.id]: LANDMARKS.filter((l) => l.city === 'Kyoto') as Place[] }
const mins = (s: string) => +s.slice(0, 2) * 60 + +s.slice(3)

describe('geo', () => {
  it('resolves every landmark to a real base city near it', () => {
    for (const l of LANDMARKS) { const c = findCity(l.city, l.country); expect(c, l.city).toBeTruthy(); expect(haversineKm(l, c!), l.name).toBeLessThan(200) }
  })
  it('searches across types and ignores accents', () => {
    expect(search('Japan')[0].type).toBe('country'); expect(search('ha long').map((h) => h.id)).toContain('ha-long-bay'); expect(search('eiffel')[0].id).toBe('eiffel-tower')
    expect(searchAirports('HAN')[0].iata).toBe('HAN'); expect(searchAirports('Tokyo').map((a) => a.iata)).toContain('HND')
  })
})

describe('planner', () => {
  it('creates continuous days with the right kinds', () => {
    const d = plan(cfg(), [tokyo, kyoto], pool)
    expect(d.map((x) => x.kind)).toEqual(['arrival', 'full', 'full', 'transfer', 'full', 'departure'])
    d.forEach((x, i) => expect(x.date).toBe(addDays('2027-04-05', i)))
  })
  it('never overlaps activities, never repeats a place', () => {
    for (const pace of ['relaxed', 'balanced', 'packed'] as const) {
      const d = plan(cfg({ pace }), [tokyo, kyoto], pool), ids = d.flatMap((x) => x.activities.flatMap((a) => a.place?.id ?? []))
      expect(new Set(ids).size).toBe(ids.length)
      for (const x of d) for (let i = 1; i < x.activities.length; i++) expect(mins(x.activities[i].start), `${pace} day ${x.index}: ${x.activities[i].title}`).toBeGreaterThanOrEqual(mins(x.activities[i - 1].start) + x.activities[i - 1].minutes)
    }
  })
  it('allows enough time to travel between stops', () => {
    for (const x of plan(cfg({ pace: 'packed' }), [tokyo, kyoto], pool)) for (let i = 1; i < x.activities.length; i++) { const a = x.activities[i], b = x.activities[i - 1]; if (a.type === 'sight') expect(mins(a.start)).toBeGreaterThanOrEqual(mins(b.start) + b.minutes + (a.travel?.minutes ?? 0)) }
  })
  it('gives distant landmarks their own full day', () => {
    const d = plan(cfg({ include: ['lm:mount-fuji'] }), [tokyo, kyoto], pool).find((x) => x.activities.some((a) => a.place?.id === 'lm:mount-fuji'))!
    expect(d.kind).toBe('full'); expect(d.activities.filter((a) => a.type === 'sight')).toHaveLength(1)
  })
  it('honours exclusions and calmer days', () => {
    const d = plan(cfg({ exclude: ['lm:tokyo-tower'] }), [tokyo, kyoto], pool)
    expect(JSON.stringify(d)).not.toContain('lm:tokyo-tower')
  })
  it('respects published opening hours', () => {
    const p = { ...LANDMARKS[0], openingHours: 'Tu-Su 09:00-17:00' }
    expect(isOpen(p, '2027-04-05', 600, 60, 'FR')).toBe(false) // a Monday
    expect(isOpen(p, '2027-04-06', 600, 60, 'FR')).toBe(true)
    expect(isOpen({ ...p, openingHours: undefined }, '2027-04-06', 600, 60, 'FR')).toBeUndefined()
  })
})

const hotel = (p: Partial<HotelOffer> = {}): HotelOffer => ({ providerHotelId: 'h', offerId: 'o', name: 'H', address: '', amenities: [], room: 'R', total: 300, perNight: 100, currency: 'USD', taxesExcluded: 10, rating: 8.5, provider: 'LiteAPI', status: 'live_quote', retrievedAt: '2027-01-01T00:00:00Z', expiresAt: '2027-01-01T00:30:00Z', checkin: '2027-04-05', checkout: '2027-04-08', bookingUrl: '', bookingLinkKind: 'search elsewhere', ...p })
describe('budget', () => {
  const days = plan(cfg(), [tokyo, kyoto], pool), t0 = Date.parse('2027-01-01T00:10:00Z')
  it('sums exactly the known lines and lists the unknown ones', () => {
    const b = computeBudget(cfg({ budget: 1000 }), days, { hotels: { 0: hotel() } }, { shopping: 200 }, { USD: 1 }, t0)
    expect(b.total).toBeCloseTo(b.lines.reduce((s, l) => s + (l.amount ?? 0), 0), 2)
    expect(b.lines.find((l) => l.label === 'H')).toMatchObject({ amount: 310, status: 'live_quote' })
    expect(b.missing).toContain('International flights'); expect(b.missing).toContain('Hotel in Kyoto')
    expect(b.remaining).toBeCloseTo(1000 - b.total, 2); expect(b.perPerson).toBeCloseTo(b.total / 2, 1)
  })
  it('stops calling a quote live once it expires', () => {
    expect(computeBudget(cfg(), days, { hotels: { 0: hotel() } }, {}, { USD: 1 }, t0 + 864e5).lines.find((l) => l.label === 'H')!.status).toBe('estimate')
  })
  it('leaves amounts out rather than guessing a missing exchange rate', () => {
    expect(convert(10, 'JPY', 'USD', null)).toBeNull(); expect(convert(300, 'JPY', 'USD', { JPY: 150 })).toBe(2)
    expect(computeBudget(cfg({ currency: 'INR' }), days, {}, {}, null, t0).lines.find((l) => l.category === 'food')!.amount).toBeNull()
  })
  it('parses only unambiguous fees', () => {
    expect(parseFee('12 EUR')).toEqual({ amount: 12, currency: 'EUR' }); expect(parseFee('EUR 12.50')).toEqual({ amount: 12.5, currency: 'EUR' })
    expect(parseFee('Paid (amount not published)')).toBeNull(); expect(parseFee('Free')).toBe('free')
  })
  it('suggests only comparable cheaper hotels', () => {
    const sel = { hotels: { 0: hotel() } }, b = computeBudget(cfg(), days, sel, {}, { USD: 1 }, t0)
    const s = savings(b, cfg(), sel, { hotels: { 0: [hotel({ offerId: 'bad', total: 50, rating: 5 }), hotel({ offerId: 'good', total: 200, rating: 8.3 })] }, flights: [] }, { USD: 1 })
    expect(s.find((x) => x.id === 'hotel-0')).toMatchObject({ saves: 100, action: { offerId: 'good' } })
  })
})

describe('provider parsing', () => {
  const q = { at: tokyo, checkin: '2027-04-05', checkout: '2027-04-08', adults: 2, childrenAges: [], rooms: 1, currency: 'USD', nationality: 'US' }
  const rates = { data: [{ hotelId: 'lp1', roomTypes: [{ offerId: 'x', rates: [{ name: 'Double', boardName: 'Breakfast', retailRate: { total: [{ amount: 300, currency: 'USD' }], taxesAndFees: [{ included: true, amount: 20, currency: 'USD' }, { included: false, amount: 9, currency: 'USD' }] }, cancellationPolicies: { refundableTag: 'RFN', cancelPolicyInfos: [{ cancelTime: '2027-04-01 10:00:00' }] } }] }] }, { hotelId: 'ghost', roomTypes: [{ rates: [{ retailRate: { total: [{ amount: 1, currency: 'USD' }] } }] }] }] }
  it('maps LiteAPI rates, labels sandbox data, and drops unidentified hotels', () => {
    const o = parseRates(rates, new Map([['lp1', { id: 'lp1', name: 'Real Hotel', address: 'Street 1', city: 'Tokyo' }]]), q, true)
    expect(o).toHaveLength(1); expect(o[0]).toMatchObject({ name: 'Real Hotel', total: 300, perNight: 100, taxesIncluded: 20, taxesExcluded: 9, refundable: true, status: 'test_quote', bookingLinkKind: 'search elsewhere' })
  })
  it('puts an adult in every room', () => { expect(occupancies(3, [5, 7], 2)).toEqual([{ adults: 2, children: [5] }, { adults: 1, children: [7] }]); expect(occupancies(1, [], 3)).toHaveLength(1) })
  it('maps Duffel offers and flags test mode', () => {
    const seg = { marketing_carrier: { name: 'ANA', iata_code: 'NH' }, marketing_carrier_flight_number: '830', origin: { iata_code: 'BOM' }, destination: { iata_code: 'NRT' }, departing_at: '2027-04-05T20:00:00', arriving_at: '2027-04-06T07:30:00', passengers: [{ baggages: [{ type: 'checked', quantity: 2 }] }] }
    const [o] = parseOffers([{ id: 'off', owner: { name: 'ANA' }, total_amount: '512.40', total_currency: 'USD', tax_amount: '40.10', live_mode: false, expires_at: '2027-01-01T00:00:00Z', slices: [{ duration: 'PT8H', segments: [seg] }], conditions: { refund_before_departure: null } }], { from: 'BOM', to: 'NRT', depart: '2027-04-05', adults: 1, childrenAges: [], cabin: 'economy' })
    expect(o).toMatchObject({ total: 512.4, status: 'test_quote', baggage: ['2 × checked bag'], refundable: undefined }); expect(o.slices[0].segments[0].flightNumber).toBe('NH830')
  })
  it('maps OpenStreetMap elements without inferring fees', () => {
    expect(toPlace({ type: 'way', id: 1, center: { lat: 1, lon: 2 }, tags: { name: 'X', tourism: 'museum', fee: 'yes' } }, 'sight')).toMatchObject({ id: 'osm:way/1', category: 'museum', fee: 'Paid (amount not published)' })
    expect(toPlace({ type: 'node', id: 2, lat: 1, lon: 2, tags: {} }, 'sight')).toBeNull()
  })
  it('splits wiki extracts into sections', () => { const r = parseSections('Intro.\n\n\n== History ==\nOld.\n\n=== Early ===\nEarlier.\n\n\n== Eat ==\nPho.'); expect(r.intro).toBe('Intro.'); expect(r.sections.Eat).toBe('Pho.'); expect(r.sections.History).toContain('Early:') })
})
