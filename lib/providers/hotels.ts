import { notConfigured, AppError } from '../errors'
import { getJson } from '../http'
import type { HotelOffer, LatLng } from '../types'

const BASE = 'https://api.liteapi.travel/v3.0'
const QUOTE_MINUTES = 30

export type HotelQuery = { at: LatLng; checkin: string; checkout: string; adults: number; childrenAges: number[]; rooms: number; currency: string; nationality: string; hotelIds?: string[] }

export const nights = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5)

/** Spread guests over rooms so each room has at least one adult. */
export function occupancies(adults: number, childrenAges: number[], rooms: number) {
  const n = Math.min(rooms, adults)
  return Array.from({ length: n }, (_, i) => ({
    adults: Math.floor(adults / n) + (i < adults % n ? 1 : 0), children: childrenAges.filter((_, k) => k % n === i),
  }))
}

const num = (v: any) => (Array.isArray(v) ? v[0] : v) as { amount: number; currency: string } | undefined

export function parseRates(rates: any, details: Map<string, any>, q: HotelQuery, sandbox: boolean, whitelabel?: string): HotelOffer[] {
  const now = Date.now(), n = nights(q.checkin, q.checkout), out: HotelOffer[] = []
  for (const h of rates?.data ?? []) {
    const d = details.get(h.hotelId)
    if (!d) continue // no verified identity, no listing
    for (const rt of h.roomTypes ?? []) {
      const list = rt.rates ?? []
      if (!list.length) continue
      // offerRetailRate prices the whole offer (all rooms); fall back to summing its rates.
      const whole = num(rt.offerRetailRate)
      const first = num(list[0].retailRate?.total)
      const total = whole?.amount ?? list.reduce((s: number, r: any) => s + (num(r.retailRate?.total)?.amount ?? NaN), 0)
      const currency = whole?.currency ?? first?.currency
      if (!Number.isFinite(total) || !currency) continue
      const taxes = list.flatMap((r: any) => r.retailRate?.taxesAndFees ?? [])
      const tax = (inc: boolean) => taxes.filter((t: any) => !!t.included === inc && (!t.currency || t.currency === currency)).reduce((s: number, t: any) => s + (t.amount ?? 0), 0)
      const cp = list[0].cancellationPolicies
      out.push({
        providerHotelId: h.hotelId, offerId: `${h.hotelId}:${rt.offerId ?? rt.roomTypeId}`, name: d.name,
        address: [d.address, d.city].filter(Boolean).join(', '), lat: d.latitude, lng: d.longitude, photo: d.main_photo || d.thumbnail,
        stars: d.stars || undefined, rating: d.rating || undefined, reviewCount: d.reviewCount || undefined, amenities: (d.facilities ?? d.hotelFacilities ?? []).slice(0, 8).map((f: any) => f.name ?? f).filter((f: any) => typeof f === 'string'),
        room: list.length > 1 ? `${list.length} × ${list[0].name}` : list[0].name, board: list[0].boardName,
        total: round(total), perNight: round(total / n), currency, taxesIncluded: tax(true) || undefined, taxesExcluded: round(tax(false)),
        refundable: cp?.refundableTag ? cp.refundableTag === 'RFN' : undefined, cancelBy: cp?.cancelPolicyInfos?.[0]?.cancelTime,
        provider: 'LiteAPI', status: sandbox ? 'test_quote' : 'live_quote', retrievedAt: new Date(now).toISOString(), expiresAt: new Date(now + QUOTE_MINUTES * 60_000).toISOString(),
        checkin: q.checkin, checkout: q.checkout,
        ...(whitelabel
          ? { bookingUrl: `https://${whitelabel}/hotels/${h.hotelId}?${new URLSearchParams({ checkin: q.checkin, checkout: q.checkout, adults: String(q.adults) })}`, bookingLinkKind: 'partner booking' as const }
          : { bookingUrl: `https://www.booking.com/searchresults.html?${new URLSearchParams({ ss: `${d.name} ${d.city ?? ''}`, checkin: q.checkin, checkout: q.checkout, group_adults: String(q.adults), no_rooms: String(q.rooms) })}`, bookingLinkKind: 'search elsewhere' as const }),
      })
    }
  }
  return out
}
const round = (n: number) => Math.round(n * 100) / 100

export const hotelsReady = () => !!process.env.LITEAPI_KEY

export async function searchHotels(q: HotelQuery): Promise<HotelOffer[]> {
  const key = process.env.LITEAPI_KEY
  if (!key) throw notConfigured('Live hotel pricing', 'LITEAPI_KEY')
  if (nights(q.checkin, q.checkout) < 1) throw new AppError('invalid', 'Check-out must be after check-in.')
  const headers = { 'X-API-Key': key, 'Content-Type': 'application/json' }
  const list = await getJson(`${BASE}/data/hotels?${new URLSearchParams({ latitude: String(q.at.lat), longitude: String(q.at.lng), radius: '12000', limit: '100' })}`, { headers }, 'LiteAPI')
  const details = new Map<string, any>((list.data ?? []).map((h: any) => [h.id, h]))
  const ids = q.hotelIds ?? [...details.keys()]
  if (!ids.length) return []
  const rates = await getJson(`${BASE}/hotels/rates`, {
    method: 'POST', headers,
    body: JSON.stringify({ hotelIds: ids, checkin: q.checkin, checkout: q.checkout, currency: q.currency, guestNationality: q.nationality, occupancies: occupancies(q.adults, q.childrenAges, q.rooms), timeout: 12, maxRatesPerHotel: 3 }),
  }, 'LiteAPI')
  return parseRates(rates, details, q, key.startsWith('sand'), process.env.LITEAPI_WHITELABEL_DOMAIN)
}
