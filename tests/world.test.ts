process.env.PGLITE_DIR = 'memory://'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chooseStops, findPlaces } from '@/lib/parse'
import { find, place } from '@/lib/places'
import { stopsFor } from '@/lib/reader'
import { awayBlock, plan, type Travel } from '@/lib/planner'
import { fromOsm, fromVoyage, fromWikipedia, guideLinks } from '@/lib/providers/geocode'
import { amenitiesOf } from '@/lib/providers/osm'
import { findCity } from '@/lib/geo'
import type { Place } from '@/lib/types'

/** Answers from stub gazetteers, by host. Anything not listed is "down", as in an outage. */
const net = (answers: Record<string, (u: URL) => unknown>) => vi.stubGlobal('fetch', vi.fn(async (input: any) => {
  const u = new URL(String(input?.url ?? input)), a = answers[u.host]
  return a ? new Response(JSON.stringify(a(u))) : new Response('busy', { status: 503 })
}))
afterEach(() => vi.unstubAllGlobals())
const osmHit = (id: number, name: string, state: string, cc: string, lat: number, lon: number, importance: number, addresstype = 'village') => ({ osm_type: 'relation', osm_id: id, name, lat: String(lat), lon: String(lon), importance, addresstype, category: 'boundary', type: 'administrative', boundingbox: [String(lat - 0.02), String(lat + 0.02), String(lon - 0.02), String(lon + 0.02)], address: { state, country_code: cc, village: name } })

describe('reading place names', () => {
  const names = (s: string) => { const f = findPlaces(s); return { cities: f.cities.map((c) => c.city.name), unknown: f.unknown!.map((u) => [u.name, u.after]) } }
  it('keeps names the built-in list lacks, with what follows the comma', () => {
    expect(names('I want to visit Hallstatt, Austria for 4 days.').unknown).toEqual([['Hallstatt', 'Austria']])
    expect(names('4 days on the Isle of Skye, Scotland')).toEqual({ cities: [], unknown: [['Isle of Skye', 'Scotland']] })
    expect(names('trip to gasadalur for 3 days').unknown).toEqual([['gasadalur', undefined]])
  })
  it('does not cut a longer name down to a town it contains', () => {
    expect(names('Big Sur for 3 days')).toEqual({ cities: [], unknown: [['Big Sur', undefined]] })
    expect(names('10 days in Tristan da Cunha').cities).toEqual([])
  })
  it('reads the towns of the Vietnam example in order', () => expect(names('Plan a 12-day trip covering Vietnam, including Da Nang, Hoi An and Hanoi.').cities).toEqual(['Da Nang', 'Hội An', 'Hanoi']))
  it('takes a total given before or after a list as the length of the trip', () => {
    for (const s of ['10 days in Tokyo, Kyoto and Osaka', 'Tokyo, Kyoto and Osaka for 10 days', '5 days in Bali and Singapore']) expect(findPlaces(s).cities.every((c) => !c.nights), s).toBe(true)
    expect(findPlaces('5 days in Paris and 5 days in Kyoto').cities.map((c) => c.nights)).toEqual([5, 5])
  })
  it('keeps the length given for a whole country', async () => {
    net({})
    const stops = async (s: string, n?: number) => (await stopsFor(findPlaces(s), n)).stops.map((x) => [x.city.country, x.nights])
    expect(await stops('4 days in the Maldives and 3 days in Kyoto', 3)).toEqual([['MV', 4], ['JP', 3]])
    const two = await stops('5 days in Italy and 4 days in Greece', 4), sum = (cc: string) => two.filter((x) => x[0] === cc).reduce((n, x) => n + (x[1] as number), 0)
    expect([sum('IT'), sum('GR')]).toEqual([5, 4])
    expect((await stops('10 days in Japan and Iceland', 9)).reduce((n, x) => n + (x[1] as number), 0)).toBe(9)
  })
  it('does not mistake ordinary words for places', () => expect(names('relaxing beach holiday in summer with my wife')).toEqual({ cities: [], unknown: [] }))
})

describe('finding places', () => {
  it('asks which one when a name is shared', async () => {
    net({ 'geocoding-api.open-meteo.com': () => ({ results: [] }), 'nominatim.openstreetmap.org': () => [] })
    const r = await find('Springfield')
    expect(r.sure).toBe(false)
    expect(r.hits.length).toBeGreaterThan(3)
    const s = await stopsFor(findPlaces('10 days in Springfield'), 9)
    expect(s.stops).toEqual([])
    expect(s.ask).toContain('Which do you mean')
  })
  it('resolves a village nobody listed, and remembers it by id', async () => {
    net({ 'nominatim.openstreetmap.org': () => [osmHit(7, 'Zedvika', 'Vágar', 'fo', 62.11, -7.43, 0.3)] })
    const r = await find('Zedvika')
    expect(r).toMatchObject({ sure: true, hits: [{ name: 'Zedvika', code: 'FO', lat: 62.11 }] })
    expect(await place(+r.hits[0].id)).toMatchObject({ name: 'Zedvika', country: 'FO' })
  })
  it('says a name was not found instead of guessing', async () => {
    net({ 'geocoding-api.open-meteo.com': () => ({}), 'nominatim.openstreetmap.org': () => [], 'en.wikivoyage.org': () => ({}) })
    expect(await stopsFor(findPlaces('I want to go to Zzyzxqy for 3 days'), 2)).toMatchObject({ stops: [], missing: ['Zzyzxqy'] })
  })
  it('still works from the built-in list when every service is down', async () => {
    net({})
    const r = await find('Kyoto, Japan')
    expect(r.sure).toBe(true)
    expect(r.down).toContain('OpenStreetMap')
    expect((await stopsFor(findPlaces('Paris and Kyoto for 8 days'), 7)).stops.map((s) => s.city.name)).toEqual(['Paris', 'Kyoto'])
  })
  it('prefers the famous region to the village that shares its name', async () => { net({}); expect((await find('Cappadocia')).hits[0]).toMatchObject({ type: 'destination', code: 'TR' }) })
})

describe('gazetteer records', () => {
  it('reads towns and regions from the travel guide, not topics', () => {
    const page = (t: string) => ({ pageid: 5, title: 'Patagonia (Argentina)', length: 20_000, coordinates: [{ lat: -45, lon: -69 }], templates: [{ title: `Template:Usable${t}` }] })
    expect(fromVoyage(page('region'))).toMatchObject({ id: -20, name: 'Patagonia', region: 'Argentina', country: 'AR', kind: 'region' })
    expect(fromVoyage(page('topic'))).toBeUndefined()
  })
  it('lists the towns under Cities', () => expect(guideLinks("==Cities==\n* {{marker|type=city|name=[[Esquel]]}} near [[Trevelin]]\n* [[El Bolsón|Bolsón]]\n==See==\n* [[Museum]]\n")).toEqual(['Esquel', 'El Bolsón']))
  it('takes only regions from Wikipedia, with ids that never meet the others', () => {
    const p = (description: string) => ({ pageid: 65433, title: 'Patagonia', description, length: 111067, coordinates: [{ lat: -41, lon: -68 }] })
    const r = fromWikipedia(p('Geographical region in South America'))!
    expect(r).toMatchObject({ country: 'AR', kind: 'region' })
    expect(Number.isSafeInteger(r.id) && r.id < -1e15).toBe(true)
    expect(fromWikipedia(p('Clothing company'))).toBeUndefined()
  })
  it('gives OpenStreetMap places a reversible id', () => expect(fromOsm(osmHit(42, 'X', 'S', 'at', 47, 13, 0.4))!.id).toBe(-(42 * 4 + 3)))
  it('reports only the amenities the map states', () => expect(amenitiesOf({ internet_access: 'wlan', swimming_pool: 'no', wheelchair: 'limited' })).toEqual(['Wi-Fi']))
})

describe('planning where roads end', () => {
  const at = findCity('Male', 'MV')!, far = findCity('Kyoto', 'JP')!
  const sight = (id: string, d: number): Place => ({ id, kind: 'sight', name: id, lat: at.lat + d, lng: at.lng, visitMinutes: 60 }) as Place
  const water: Travel = (a, b) => ({ km: 20, minutes: 30, basis: Math.abs(a.lat - b.lat) > 0.1 ? 'no road' : 'routed' })
  const config = (include: string[] = [], stops = [{ cityId: at.id, nights: 3 }]) => ({ startDate: '2027-03-10', stops, adults: 2, childrenAges: [], rooms: 1, currency: 'USD', tier: 'premium', pace: 'balanced', interests: [], include, exclude: [], dayPace: {} }) as any
  it('leaves out a place across the water unless the traveller chose it', () => {
    const pool = { [at.id]: [sight('near', 0.01), sight('island', 0.2)] }
    const titles = (inc: string[]) => plan(config(inc), [at], pool, water).flatMap((d) => d.activities)
    expect(titles([]).map((a) => a.title)).not.toContain('island')
    const got = titles(['island']).find((a) => a.title === 'island')!
    expect(got.travel!.basis).toBe('no road')
    expect(got.note).toContain('boat')
  })
  it('reserves a flight, never a drive, between countries', () => {
    const t = plan(config([], [{ cityId: at.id, nights: 2 }, { cityId: far.id, nights: 2 }]), [at, far], {}, () => ({ km: 5000, minutes: 60, basis: 'no road' })).flatMap((d) => d.activities).find((a) => a.title.startsWith('Travel from'))!
    expect(t).toMatchObject({ travel: { minutes: 0, basis: 'no road' } })
    expect(t.minutes).toBeGreaterThan(500)
    expect(t.note).toContain('flight')
    expect(awayBlock({ lat: 4, lng: 73 }, { lat: 5, lng: 73 }).by).toBe('boat or flight')
  })
  it('does not send a short trip to a city only because it is large', () => expect(chooseStops({ countries: ['MV'], cities: [], landmarks: [] }, 6).map((s) => s.city.name)).toEqual(['Male']))
})
