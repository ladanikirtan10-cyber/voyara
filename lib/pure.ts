import type { HotelOffer, LatLng, Stay } from './types'

// Small helpers that run on the server and in the browser alike.

const LETTER: Record<string, string> = { đ: 'd', ð: 'd', ø: 'o', æ: 'ae', œ: 'oe', ß: 'ss', ł: 'l', ı: 'i', þ: 'th' }
export const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[đðøæœßłıþ]/g, (c) => LETTER[c]).trim()

export function haversineKm(a: LatLng, b: LatLng) {
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

/** A mapped hotel the traveller chose, rather than a provider's priced offer. */
export const isStay = (h: HotelOffer | Stay): h is Stay => 'placeId' in h
