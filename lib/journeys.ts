import { airport, type Airport, country, countryCode, findCity, haversineKm, nearestAirports, searchAirports } from './geo'
import { addDays, arrivalClock } from './planner'
import type { LatLng, TripConfig } from './types'

// The flights and crossings a trip needs, worked out from its stops: from home, between stops no road connects, and back.

export type Port = LatLng & { iata: string; name: string; city: string; away: number } // away: km from the place it serves
export type Journey = {
  id: string // "home", "out", "back" or "leg1": stable while the stops stay the same
  key: 'international' | 'domestic'
  title: string; from?: Port; to?: Port; more: { from: Port[]; to: Port[] } // other airports within reach
  depart: string; return?: string; km: number; minutes: number; note?: string
  sig: string // what a fare was entered for; a different date or party makes it out of date
}
type Stop = LatLng & { name: string; country: string; checkin: string; checkout: string }

/** Time in the air: 830 km/h cruise plus 40 minutes to climb, land and taxi. */
export const airMinutes = (km: number) => Math.round((km / 830) * 60 + 40)

export function homeAirport(c: Pick<TripConfig, 'originAirport' | 'originCity'>): Airport | undefined {
  if (c.originAirport) return airport(c.originAirport)
  if (!c.originCity) return
  const town = findCity(c.originCity.split(',')[0].trim())
  return (town && nearestAirports(town, 1)[0]) ?? searchAirports(c.originCity, 1)[0]
}

const port = ({ iata, name, city, lat, lng, away }: Port): Port => ({ iata, name, city, lat, lng, away })
const ports = (at: LatLng, abroad: boolean) => nearestAirports(at, 3, 300, abroad).map(port)

/** `far[i]`: no road, or too long a drive, between stop i-1 and stop i. */
export function journeys(stops: Stop[], far: boolean[], c: TripConfig): Journey[] {
  const out: Journey[] = [], home = homeAirport(c), first = stops[0], last = stops.at(-1)!, party = `${c.adults}+${c.childrenAges.join('.')}`
  const add = (id: string, title: string, a: Port[], b: Port[], ends: [LatLng, LatLng], abroad: boolean, depart: string, ret?: string, note?: string) => {
    // Two islands can share an airport; then the way between them is a boat.
    const from = a[0], to = b.find((x) => x.iata !== from?.iata) === b[0] ? b[0] : undefined, air = from && to
    const km = Math.round(air ? haversineKm(from, to) : haversineKm(...ends))
    out.push({ id, key: abroad ? 'international' : 'domestic', title, ...(air && { from, to }), more: { from: a, to: b }, depart, return: ret, km, minutes: air ? airMinutes(km) : 0, note: note ?? (air ? undefined : 'No airport serves both ends. Look for a boat.'), sig: `${title}|${depart}|${ret ?? ''}|${party}` })
  }
  const homeIn = home && countryCode(home.country), foreign = (s: Stop) => (homeIn ? homeIn !== s.country : home!.country !== country(s.country)?.name)
  if (home && haversineKm(home, first) > 250) {
    const start = [port({ ...home, away: 0 })], a = ports(first, foreign(first)), b = ports(last, foreign(last)), km = haversineKm(home, first)
    // The plan expects an arrival by early afternoon, which a long flight only makes by leaving the day before.
    const early = arrivalClock(home, first, first.checkin, 7 * 60, airMinutes(km) + 180) > 14 * 60, depart = early ? addDays(first.checkin, -1) : first.checkin
    const note = early ? 'Leaves the day before, to arrive in time for the first afternoon.' : undefined
    if (a[0]?.iata === b[0]?.iata) add('home', `${home.city} to ${first.name}${last !== first ? `, back from ${last.name}` : ' and back'}`, start, a, [home, first], foreign(first), depart, last.checkout, note)
    else {
      add('out', `${home.city} to ${first.name}`, start, a, [home, first], foreign(first), depart, undefined, note)
      add('back', `${last.name} to ${home.city}`, b, start, [last, home], foreign(last), last.checkout)
    }
  }
  stops.forEach((s, i) => { if (i && far[i]) add(`leg${i}`, `${stops[i - 1].name} to ${s.name}`, ports(stops[i - 1], stops[i - 1].country !== s.country), ports(s, stops[i - 1].country !== s.country), [stops[i - 1], s], stops[i - 1].country !== s.country, s.checkin) })
  const order = (j: Journey) => (j.id === 'back' ? 99 : j.id.startsWith('leg') ? +j.id.slice(3) : 0)
  return out.sort((x, y) => order(x) - order(y))
}

/** Kilometres between the airports used and the places stayed at, for the cost of getting there. Roads are taken as 1.3 times the straight line. */
export function transferKm(list: Journey[]) {
  return Math.round(list.reduce((s, j) => s + ((j.from?.away ?? 0) + (j.to?.away ?? 0)) * (j.return ? 2 : 1) * 1.3, 0))
}
