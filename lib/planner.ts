import OpeningHours from 'opening_hours'
import { haversineKm, utcOffset } from './geo'
import type { Activity, Basis, City, Day, LatLng, Pace, Place, TripConfig } from './types'

// Deterministic scheduler. It only arranges places it is given; it never invents one.

const PACE: Record<Pace, { sights: number; start: number; end: number }> = {
  relaxed: { sights: 2, start: 10 * 60, end: 17 * 60 + 30 },
  balanced: { sights: 3, start: 9 * 60, end: 18 * 60 + 30 },
  packed: { sights: 5, start: 8 * 60 + 30, end: 19 * 60 + 30 },
}
const DAY_TRIP_KM = 35
const MARGIN = 5 // minutes to park, wait or find the entrance
const LUNCH = 12 * 60 + 30

export type Travel = (a: LatLng, b: LatLng) => { km: number; minutes: number; basis: Basis }

/** Used only when no routing service answered; the UI shows the basis next to every figure. */
export const straightLine: Travel = (a, b) => {
  const km = haversineKm(a, b) * 1.3
  const kmh = km < 15 ? 18 : km < 60 ? 40 : 65
  return { km, minutes: km < 0.2 ? 0 : Math.ceil((km / kmh) * 60), basis: 'straight-line estimate' }
}

/** Minutes a journey without a road takes out of the day. Times are allowances to plan around, not timetables. */
export function awayBlock(a: LatLng, b: LatLng): { minutes: number; by: 'flight' | 'boat or flight' } {
  const km = haversineKm(a, b)
  // Air: 830 km/h, 40 minutes to climb and land, three hours for both airports. Sea: 35 km/h and two hours around it.
  return km > 250 ? { minutes: Math.min(840, Math.round((km / 830) * 60 + 220)), by: 'flight' } : { minutes: Math.min(540, Math.max(150, Math.round((km / 35) * 60 + 120))), by: 'boat or flight' }
}

/** Local clock on arrival, in minutes after midnight of the departure day. */
export const arrivalClock = (a: LatLng, b: LatLng, date: string, leave: number, minutes: number) => leave + minutes + utcOffset(b, date) - utcOffset(a, date)
/** Buses and trains need waiting for and rarely go door to door, so the plan leaves more room than the drive. */
const allow = (c: TripConfig, leg: { km: number; minutes: number }) => (!leg.minutes ? 0 : c.transport === 'public' && leg.km > 1.5 ? MARGIN + Math.round(leg.minutes * 0.6) : MARGIN)

export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)

/** true/false when published hours are parseable, undefined when unknown. */
export function isOpen(p: Place, date: string, from: number, minutes: number, cc: string): boolean | undefined {
  if (!p.openingHours) return undefined
  try {
    const oh = new OpeningHours(p.openingHours, { lat: p.lat, lon: p.lng, address: { country_code: cc.toLowerCase(), state: '' } } as any)
    const [y, m, d] = date.split('-').map(Number)
    const at = (min: number) => new Date(y, m - 1, d, 0, min)
    return oh.getState(at(from)) && oh.getState(at(from + minutes - 15))
  } catch { return undefined }
}

function score(p: Place, c: TripConfig) {
  // How widely a place is known counts for most, then the traveller's interests.
  let s = p.id.startsWith('lm:') ? 6 : Math.min(6, (p.fame ?? 0) / 3)
  if (p.category && c.interests.includes(p.category)) s += 3
  if ((p.visitMinutes ?? 60) <= 30) s -= 1
  if (p.minor) s -= 3
  if (p.website) s += 0.5
  if (p.openingHours) s += 0.5
  return s
}

export function plan(c: TripConfig, cities: City[], pool: Record<number, Place[]>, travel: Travel = straightLine): Day[] {
  const days: Day[] = []
  const used = new Set<string>()
  let date = c.startDate, index = 0
  let lands = 0 // minutes into today at which an overnight journey arrives

  c.stops.forEach((stop, si) => {
    const city = cities[si], prev = cities[si - 1]
    const places = (pool[stop.cityId] ?? []).filter((p) => !c.exclude.includes(p.id))
    const food = places.filter((p) => p.kind === 'restaurant')
    const wanted = (p: Place) => c.include.includes(p.id)
    const sights = places.filter((p) => p.kind === 'sight' && !used.has(p.id))
      .filter((p) => wanted(p) || haversineKm(city, p) <= DAY_TRIP_KM || p.id.startsWith('lm:'))
      .sort((a, b) => +wanted(b) - +wanted(a) || score(b, c) - score(a, c))
    const count = stop.nights + (si === c.stops.length - 1 ? 1 : 0)

    for (let k = 0; k < count; k++) {
      const kind: Day['kind'] = index === 0 ? 'arrival' : si === c.stops.length - 1 && k === stop.nights ? 'departure' : k === 0 ? 'transfer' : 'full'
      const pace = c.dayPace[index] ?? c.pace
      const lim = PACE[pace]
      const acts: Activity[] = []
      let t = lim.start, end = lim.end, max = lim.sights
      let at: LatLng = city

      const push = (a: Omit<Activity, 'slot' | 'start'>, start: number) =>
        acts.push({ ...a, start: hhmm(start), slot: start < 12 * 60 ? 'morning' : start < 17 * 60 + 30 ? 'afternoon' : 'evening' })

      if (kind === 'arrival') {
        t = 15 * 60; max = 1
        push({ type: 'transfer', title: `Arrive in ${city.name} and check in`, minutes: 90, note: 'Kept light: adjust once your flight times are confirmed.' }, 13 * 60 + 30)
      } else if (kind === 'transfer') {
        const leg = travel(prev, city)
        const start = Math.max(9 * 60, lands ? lands + 150 : 0), far = leg.km > 700 || leg.basis === 'no road', away = awayBlock(prev, city)
        // Beyond road-trip range the traveller flies; the schedule only reserves time for it.
        const minutes = far ? away.minutes : Math.min(Math.round(leg.minutes * 1.2), 540), clock = far ? arrivalClock(prev, city, date, start, minutes) : start + minutes
        const overnight = clock >= 23 * 60 + 30
        push({ type: 'transfer', title: `Travel from ${prev.name} to ${city.name}`, minutes, travel: far ? { km: haversineKm(prev, city), minutes: 0, basis: leg.basis === 'routed' ? 'straight-line estimate' : leg.basis } : { km: leg.km, minutes: leg.minutes, basis: leg.basis },
          note: far ? `Time reserved for a ${away.by}, including the airport or harbour. Check real timetables.${overnight ? ` It crosses time zones, so expect to land the next day at about ${hhmm(Math.round(Math.max(0, clock - 1440) / 30) * 30)} local time.` : ''}` : leg.basis === 'routed' ? (c.transport === 'car' ? 'By rental car, with time for breaks.' : c.transport === 'taxi' ? 'By private car, with time for breaks.' : 'Time by road. A train may be faster where there is one.') : 'Road times were unavailable, so this is an estimate from the distance.' }, start)
        lands = overnight ? Math.max(0, clock - 1440) || 1 : 0
        // Flying west gives hours back, but nobody sightsees after ten hours in the air.
        t = Math.ceil((overnight ? 24 * 60 : minutes > 600 ? Math.max(clock, 18 * 60) : clock) / 5) * 5 + (overnight ? 0 : 45); max = Math.max(0, Math.min(max, Math.floor((end - t) / 150)))
      } else {
        if (lands) {
          const at = Math.ceil(Math.max(lands, 6 * 60) / 30) * 30
          push({ type: 'transfer', title: `Arrive in ${city.name} and check in`, minutes: 90, note: 'After an overnight journey. Adjust once your real arrival time is known.' }, at)
          t = Math.max(t, at + 120); max = Math.min(max, 2); lands = 0
        }
        if (kind === 'departure') { end = 12 * 60; max = Math.min(max, 1) }
      }

      let lunched = t > 14 * 60
      let dinnerNote: string | undefined
      const eat = (title: string, start: number) => {
        const fits = food.filter((f) => !used.has(f.id) && (!c.food || c.food === 'any' || f.diet?.includes(c.food) || f.cuisine?.includes(c.food)) && isOpen(f, date, start, 60, city.country) !== false)
        const by = (from: LatLng) => fits.filter((f) => haversineKm(from, f) < 3).sort((a, b) => haversineKm(from, a) - haversineKm(from, b))[0]
        const ok = by(at) ?? (title === 'Dinner' ? by(city) : undefined) // back at base when nothing is mapped by the last stop
        if (ok) used.add(ok.id)
        push({ type: 'meal', title: ok ? `${title} at ${ok.name}` : `${title}, your choice nearby`, minutes: title === 'Lunch' ? 60 : 90, place: ok,
          travel: ok && travel(at, ok), note: ok ? undefined : c.food && c.food !== 'any' ? `No ${c.food} restaurant is tagged nearby in OpenStreetMap.` : undefined }, start)
        if (ok) at = ok
      }

      for (let n = 0; n < max; ) {
        if (!lunched && t >= LUNCH - 30) { eat('Lunch', Math.max(t, LUNCH)); t = Math.max(t, LUNCH) + 60; lunched = true }
        const options = sights.filter((p) => !used.has(p.id)).map((p) => {
          const leg = travel(at, p), start = Math.ceil((t + leg.minutes + allow(c, leg)) / 5) * 5, minutes = p.visitMinutes ?? 60
          return { p, leg, start, minutes, far: haversineKm(city, p) > DAY_TRIP_KM }
        }).filter((o) => {
          if (o.leg.basis === 'no road' && !wanted(o.p)) return false // across water, or beyond any road
          if (o.far && !(n === 0 && kind === 'full')) return false // day trips get their own day
          const back = o.far ? o.leg.minutes + allow(c, o.leg) : 0
          return o.start + o.minutes + back <= (o.far ? 20 * 60 + 30 : end) && isOpen(o.p, date, o.start, o.minutes, city.country) !== false
        }).sort((a, b) => +wanted(b.p) - +wanted(a.p) || score(b.p, c) - b.leg.minutes / 8 - (score(a.p, c) - a.leg.minutes / 8))
        const o = options[0]
        if (!o) break
        if (!lunched && !o.far && o.start + o.minutes > LUNCH + 75 && t < LUNCH && n > 0) { t = LUNCH; continue }
        used.add(o.p.id)
        push({ type: 'sight', title: o.p.name, place: o.p, minutes: o.minutes, travel: o.leg,
          note: o.leg.basis === 'no road' ? 'No road reaches this place. Look for a boat, cable car, trail or guided trip, and allow more time.' : o.p.openingHours ? undefined : 'Opening hours not published in our sources. Check before you go.' }, o.start)
        t = Math.ceil((o.start + o.minutes + 10) / 5) * 5; at = o.p; n++
        if (o.far) { dinnerNote = 'day trip'; t = Math.ceil((t + o.leg.minutes) / 5) * 5; at = city; lunched = true; break }
      }
      if (!lunched && kind !== 'departure' && t <= 14 * 60 + 30) { const s = Math.max(t, LUNCH); eat('Lunch', s); t = s + 60 }
      if (kind === 'departure') push({ type: 'transfer', title: `Check out and leave ${city.name}`, minutes: 180, note: 'Time reserved for reaching the airport or station.' }, Math.max(t, 12 * 60))
      else {
        if (t < 16 * 60 + 30 && !dinnerNote) push({ type: 'rest', title: 'Free time to rest or wander', minutes: Math.min(120, 19 * 60 - t - 15) }, t + 10)
        if (t <= 21 * 60) eat('Dinner', Math.max(19 * 60, t + 15))
      }
      days.push({ index, date, cityId: city.id, cityName: city.name, kind, activities: acts.sort((a, b) => a.start.localeCompare(b.start)) })
      date = addDays(date, 1); index++
    }
  })
  return days
}
