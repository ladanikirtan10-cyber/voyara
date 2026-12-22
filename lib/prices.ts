import levels from './price-levels.json'
import { country } from './geo'

/** What a day costs in the places of a trip, against the United States. */
export type Prices = { factor: number; note: string }

/**
 * National price levels for 2025 (2024 where 2025 is not out): the World Bank's purchasing power parities divided by market
 * exchange rates, United States = 1. Travellers do not live at local prices, so a fifth of the cost is kept at US prices.
 */
export function pricesFor(stops: { country: string; nights: number }[]): Prices {
  let sum = 0, nights = 0
  const unknown = new Set<string>(), names = [...new Set(stops.map((s) => country(s.country)?.name ?? s.country))]
  for (const s of stops) {
    const l = (levels as Record<string, number>)[s.country], n = Math.max(1, s.nights)
    if (l == null) unknown.add(country(s.country)?.name ?? s.country)
    sum += (0.2 + 0.8 * (l ?? 0.6)) * n; nights += n
  }
  if (!nights) return { factor: 1, note: '' }
  if (unknown.size === names.length) return { factor: sum / nights, note: `. No price data is published for ${names.join(' or ')}, so this is a middling guess` }
  return { factor: sum / nights, note: `, at ${names.length > 2 ? 'the price levels of the countries visited' : `${names.join(' and ')} price levels`} (World Bank)` }
}
