import { notConfigured } from '../errors'
import { getJson } from '../http'
import { flightLinks } from '../links'
import type { FlightOffer } from '../types'

export type FlightQuery = { from: string; to: string; depart: string; return?: string; adults: number; childrenAges: number[]; cabin: string }

export function parseOffers(offers: any[], q: FlightQuery): FlightOffer[] {
  const now = new Date().toISOString()
  return offers.map((o) => {
    const bags = new Map<string, number>()
    for (const b of o.slices[0]?.segments[0]?.passengers?.[0]?.baggages ?? []) bags.set(b.type, (bags.get(b.type) ?? 0) + b.quantity)
    return {
      offerId: o.id, airline: o.owner.name, total: +o.total_amount, currency: o.total_currency, tax: o.tax_amount ? +o.tax_amount : undefined,
      slices: o.slices.map((s: any) => ({
        duration: s.duration, stops: s.segments.length - 1,
        segments: s.segments.map((g: any) => ({
          airline: g.marketing_carrier.name, flightNumber: `${g.marketing_carrier.iata_code}${g.marketing_carrier_flight_number}`,
          from: g.origin.iata_code, to: g.destination.iata_code, departs: g.departing_at, arrives: g.arriving_at,
        })),
      })),
      baggage: [...bags].map(([t, n]) => `${n} × ${t.replace('_', '-')} bag`),
      refundable: o.conditions?.refund_before_departure?.allowed, changeable: o.conditions?.change_before_departure?.allowed,
      provider: 'Duffel', status: o.live_mode ? 'live_quote' : 'test_quote', retrievedAt: now, expiresAt: o.expires_at,
      bookingUrl: flightLinks(q)[0].url,
    } satisfies FlightOffer
  })
}

export const flightsReady = () => !!process.env.DUFFEL_ACCESS_TOKEN

export async function searchFlights(q: FlightQuery): Promise<FlightOffer[]> {
  const key = process.env.DUFFEL_ACCESS_TOKEN
  if (!key) throw notConfigured('Live flight search', 'DUFFEL_ACCESS_TOKEN')
  const slices = [{ origin: q.from, destination: q.to, departure_date: q.depart }]
  if (q.return) slices.push({ origin: q.to, destination: q.from, departure_date: q.return })
  const j = await getJson('https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=15000', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Duffel-Version': 'v2', 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: { slices, cabin_class: q.cabin, passengers: [...Array.from({ length: q.adults }, () => ({ type: 'adult' })), ...q.childrenAges.map((age) => ({ age }))] } }),
  }, 'Duffel')
  return parseOffers(j.data.offers ?? [], q).sort((a, b) => a.total - b.total).slice(0, 60)
}
