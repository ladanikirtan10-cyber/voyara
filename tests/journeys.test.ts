import { describe, expect, it } from 'vitest'
import { computeBudget, gettingAbout } from '@/lib/budget'
import { findCity, nearestAirports, utcOffset } from '@/lib/geo'
import { journeys } from '@/lib/journeys'
import { arrivalClock, plan } from '@/lib/planner'
import { pricesFor } from '@/lib/prices'
import type { TripConfig } from '@/lib/types'

const cfg = (p: Partial<TripConfig> = {}): TripConfig => ({ startDate: '2030-04-01', stops: [], adults: 2, childrenAges: [], rooms: 1, currency: 'USD', style: 'premium', pace: 'balanced', interests: [], include: [], exclude: [], dayPace: {}, ...p })
const at = (name: string, code: string, checkin: string, checkout: string) => ({ ...findCity(name, code)!, checkin, checkout })

describe('airports', () => {
  it.each([['Kyoto', 'JP', 'KIX'], ['Paris', 'FR', 'CDG'], ['Tokyo', 'JP', 'HND'], ['Ho Chi Minh City', 'VN', 'SGN'], ['New York City', 'US', 'JFK'], ['Delhi', 'IN', 'DEL']])('%s is served by an airport travellers use', (n, c, iata) => expect(nearestAirports(findCity(n, c)!).map((a) => a.iata)).toContain(iata))
  it('puts first the airport with long-haul flights, not merely the nearest', () => {
    const best = (n: string, c: string, abroad = true) => nearestAirports(findCity(n, c)!, 3, 300, abroad)[0].iata
    expect(['Interlaken', 'Paris', 'London', 'Kyoto', 'Da Nang', 'Hanoi', 'Berlin', 'Delhi'].map((n, i) => best(n, ['CH', 'FR', 'GB', 'JP', 'VN', 'VN', 'DE', 'IN'][i]))).toEqual(['ZRH', 'CDG', 'LHR', 'KIX', 'DAD', 'HAN', 'BER', 'DEL'])
    expect(best('Kyoto', 'JP', false)).toBe('ITM')
  })
  it('knows clocks, including half hours', () => { expect(utcOffset(findCity('Delhi', 'IN')!, '2030-04-01')).toBe(330); expect(utcOffset(findCity('Paris', 'FR')!, '2030-07-01')).toBe(120); expect(utcOffset(findCity('Paris', 'FR')!, '2030-01-01')).toBe(60) })
})
describe('journeys', () => {
  it('is one round trip when the trip starts and ends in the same place', () => {
    const j = journeys([at('Paris', 'FR', '2030-04-01', '2030-04-05')], [false], cfg({ originAirport: 'DEL' }))
    expect(j).toHaveLength(1); expect(j[0]).toMatchObject({ id: 'home', return: '2030-04-05', key: 'international' })
  })
  it('goes home from the last stop and flies between far ones', () => {
    const j = journeys([at('Paris', 'FR', '2030-04-01', '2030-04-05'), at('Kyoto', 'JP', '2030-04-05', '2030-04-09')], [false, true], cfg({ originAirport: 'DEL' }))
    expect(j.map((x) => x.id)).toEqual(['out', 'leg1', 'back']); expect(j[2].from!.iata).not.toBe(j[0].to!.iata)
  })
  it('needs none for a trip near home', () => expect(journeys([at('Agra', 'IN', '2030-04-01', '2030-04-05')], [false], cfg({ originAirport: 'DEL' }))).toEqual([]))
  it('adds one unknown line for each, never a guessed fare', () => {
    const c = cfg({ originAirport: 'DEL', stops: [{ cityId: 1, nights: 4 }] }), j = journeys([at('Paris', 'FR', '2030-04-01', '2030-04-05')], [false], c)
    const l = computeBudget(c, [], {}, {}, { USD: 1 }, 0, j).lines.filter((x) => x.category.endsWith('flights')); expect(l).toHaveLength(1); expect(l[0].amount).toBeNull()
  })
})
describe('getting about', () => {
  it('charges public transport per person and cars per vehicle', () => {
    const g = gettingAbout(cfg(), 2, 0, 100); expect(g.local).toBe(120); expect(g.road).toBeCloseTo(40); expect(gettingAbout(cfg({ adults: 5, transport: 'taxi' }), 2, 0, 0).local).toBe(300)
  })
  it('lands a long flight east on the next day and starts that day late', () => {
    const a = findCity('Paris', 'FR')!, b = findCity('Kyoto', 'JP')!; expect(arrivalClock(a, b, '2030-04-03', 540, 840)).toBeGreaterThan(24 * 60)
    const d = plan(cfg({ stops: [{ cityId: a.id, nights: 2 }, { cityId: b.id, nights: 3 }] }), [a, b], {})
    expect(d[2].activities).toHaveLength(1); expect(d[3].activities[0].title).toBe('Arrive in Kyoto and check in')
  })
})

describe('price levels', () => {
  const food = (code: string) => { const c = cfg({ stops: [{ cityId: findCity(...(code === 'IN' ? ['Delhi', 'IN'] : ['Bern', 'CH']) as [string, string])!.id, nights: 3 }] }); return computeBudget(c, [{ index: 0, date: '2030-04-01', cityId: 1, cityName: 'x', kind: 'full', activities: [] }], {}, {}, { USD: 1 }, 0, [], pricesFor([{ country: code, nights: 3 }])).lines.find((l) => l.category === 'food')! }
  it('makes a day in India cost less than one in Switzerland, and says why', () => {
    expect(food('IN').amount! * 2).toBeLessThan(food('CH').amount!); expect(food('IN').basis).toMatch(/^Planning assumption: \d+ USD per adult per day, at India price levels \(World Bank\)$/)
    expect(food('IN').amount).toBe(2 * +food('IN').basis.match(/(\d+) USD/)![1]) // the sum can be redone from what is written
  })
  it('weighs countries by nights and admits missing data', () => {
    const a = pricesFor([{ country: 'IN', nights: 9 }, { country: 'CH', nights: 1 }]).factor, b = pricesFor([{ country: 'IN', nights: 1 }, { country: 'CH', nights: 9 }]).factor
    expect(a).toBeLessThan(b); expect(pricesFor([{ country: 'KP', nights: 2 }]).note).toContain('No price data is published for North Korea')
  })
})
