import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
process.env.PGLITE_DIR = 'memory://'
for (const k of ['LITEAPI_KEY', 'DUFFEL_ACCESS_TOKEN', 'OPENAI_API_KEY', 'GOOGLE_ROUTES_API_KEY']) delete process.env[k]
import { chat } from '@/lib/assistant'
import { query } from '@/lib/db'
import { chooseStops, findPlaces, parseDate, parseMoney, parseRequest } from '@/lib/parse'
import { act, actionSchema, flightSearch, flightSearchSchema, getTrip, hotelSearch, hotelSearchSchema } from '@/lib/trips'

const T = '2029-12-22', names = (s: string) => findPlaces(s).cities.map((c) => `${c.city.name}/${c.city.country}${c.nights ? `:${c.nights}` : ''}`)
describe('reading a request', () => {
  it('reads the example from the brief', () => {
    const r = parseRequest('I want to travel to Vietnam for 10 days with my family. My total budget is ₹3 lakh. I want premium hotels, shopping, historical attractions, scenic places and local experiences.', T)
    expect(r).toMatchObject({ nights: 9, family: true, money: { amount: 300000, currency: 'INR' }, style: 'premium' }); expect(r.adults).toBeUndefined(); expect(r.date).toBeUndefined()
    expect(r.interests).toEqual(expect.arrayContaining(['history', 'scenic', 'shopping', 'sightseeing']))
    expect(r.places.countries).toEqual(['VN']); expect(r.places.cities).toEqual([])
    const stops = chooseStops(r.places, 9)
    expect(stops.map((s) => s.city.name).sort()).toEqual(['Da Nang', 'Hanoi', 'Ho Chi Minh City']); expect(stops.reduce((n, s) => n + s.nights, 0)).toBe(9); expect(stops[1].city.name).toBe('Da Nang')
  })
  it.each([
    ['3 nights in Tokyo and 2 nights in Kyoto', ['Tokyo/JP:3', 'Kyoto/JP:2']], ['trip to tokyo, kyoto and osaka', ['Tokyo/JP', 'Kyoto/JP', 'Osaka/JP']], ['Paris for 4 days then Rome for 3 days', ['Paris/FR:4', 'Rome/IT:3']],
    ['a week in goa in march with nice hotels', ['Panaji/IN']], ['I want to spend a total of 5 days in bali', ['Denpasar/ID:5']], ['from Delhi to Bangkok', ['Bangkok/TH']], ['Plan my trip in May', []], ['Hanoi', ['Hanoi/VN']],
  ])('finds cities in %s', (s, want) => expect(names(s)).toEqual(want))
  it('treats days in a single city as the whole trip', () => { const r = parseRequest('5 days in Bali', T); expect(chooseStops(r.places, r.nights)).toMatchObject([{ nights: 4 }]) })
  it('takes the city after "from" as the origin', () => expect(findPlaces('fly from Delhi to Bangkok').origin?.name).toBe('Delhi'))
  it.each([['₹2 lakh', 200000, 'INR'], ['under $5,000', 5000, 'USD'], ['budget 3000', 3000, undefined], ['2.5k euros', 2500, 'EUR'], ['2 crore', 2e7, 'INR'], ['below 200000 rupees', 200000, 'INR']])('money %s', (s, amount, currency) => expect(parseMoney(s)).toEqual({ amount, currency }))
  it.each(['10 days', '2 adults from 12 March', 'day 3', 'in 2027'])('no money in %s', (s) => expect(parseMoney(s)).toBeUndefined())
  it.each([['from 12 March', '2030-03-12'], ['March 12th, 2031', '2031-03-12'], ['2030-02-05', '2030-02-05'], ['in April', '2030-04-10'], ['24 Dec', '2029-12-24']])('date %s', (s, d) => expect(parseDate(s, T)?.date).toBe(d))
  it('reads days with a mood in between, and questions without inventing a place', () => {
    expect(parseRequest('5 relaxed days in Goa', T).nights).toBe(4); expect(parseRequest('2 adults, 5 days', T).nights).toBe(4)
    expect(findPlaces('What is the best time to visit Kyoto?')).toMatchObject({ unknown: [], cities: [{ city: { name: 'Kyoto' } }] })
  })
  it('never accepts an impossible date', () => { expect(parseDate('31 February', T)).toBeUndefined(); expect(parseDate('I may go', T)).toBeUndefined() })
  it('counts travellers', () => {
    expect(parseRequest('two adults and 2 kids aged 5 and 9', T)).toMatchObject({ adults: 2, children: 2, ages: [5, 9] }); expect(parseRequest('solo trip', T).adults).toBe(1); expect(parseRequest('with my wife', T).adults).toBe(2); expect(parseRequest('with 3 friends', T).adults).toBe(4); expect(parseRequest('family of 4 with 2 children', T)).toMatchObject({ adults: 2, children: 2 })
  })
})

const user = randomUUID(), json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 })
const osm = (kind: string, lat: number, lng: number) => json({ elements: Array.from({ length: 6 }, (_, i) => ({ type: 'node', id: `${kind === 'hotel' ? 1 : kind === 'restaurant' ? 2 : 3}${i}${Math.round(lat)}`, lat: lat + i / 500, lon: lng, tags: { name: `${kind === 'hotel' ? 'Hotel' : kind === 'restaurant' ? 'Kitchen' : 'Museum'} ${'ABCDEF'[i]}lpha ${Math.round(lat)}`, tourism: kind === 'hotel' ? 'hotel' : 'museum', ...(kind === 'hotel' && i < 5 && { stars: String(i + 1) }) } })) })
let id = ''
beforeAll(async () => {
  await query('INSERT INTO users (id) VALUES ($1)', [user])
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => {
    if (url.includes('frankfurter')) return json(['INR', 'USD', 'VND'].map((quote) => ({ date: '2027-01-01', quote, rate: quote === 'USD' ? 0.0125 : 80 })))
    if (url.includes('overpass-api')) return new Response('busy', { status: 504 }) // the mirror must take over
    
    if (url.includes('overpass')) { const q = String(init.body.get('data')), m = q.match(/around:\d+,([-\d.]+),([-\d.]+)/)!; return osm(q.includes('guest_house') ? 'hotel' : q.includes('restaurant') ? 'restaurant' : 'sight', +m[1], +m[2]) }
    throw new Error('offline')
  }))
})
const say = async (m: string) => (await chat(user, m, id || undefined)).reply

describe('companion without any key', () => {
  it('asks for what is missing, then builds the trip from the whole conversation', async () => {
    const first = await chat(user, 'I want to travel to Vietnam for 10 days with my family. My total budget is ₹3 lakh. I want premium hotels, shopping and history.')
    expect(first.tripId).toBeUndefined(); expect(first.reply).toMatch(/date you arrive and how many adults and children/)
    const r = await chat(user, '12 March, 2 adults and 2 children')
    expect(r.changed).toBe(true); id = r.tripId!
    const t = await getTrip(user, id)
    expect(t.days).toHaveLength(10); expect(t.config).toMatchObject({ adults: 2, childrenAges: [8, 8], currency: 'INR', budget: 300000, style: 'premium' }); expect(t.config.startDate).toMatch(/-03-12$/); expect(r.reply).toContain('age 8')
  })
  it('changing the budget leaves everything else alone', async () => {
    const before = (await getTrip(user, id)).config
    const patch = actionSchema.parse({ type: 'update', patch: { budget: 5 } })
    expect(patch).toEqual({ type: 'update', patch: { budget: 5 } })
    expect(await say('Keep my total expenditure below ₹2 lakh')).toContain('₹2,00,000')
    expect((await getTrip(user, id)).config).toEqual({ ...before, budget: 200000 })
  })
  it('adds and removes days', async () => {
    expect(await say('Add another day in Hanoi')).toContain('Added 1 day in Hanoi'); expect((await getTrip(user, id)).days).toHaveLength(11)
    expect(await say('Add a day')).toMatch(/^In which city/)
    await say('remove one day from Hanoi'); expect((await getTrip(user, id)).days).toHaveLength(10)
  })
  it('calms one day', async () => { expect(await say('Make day 2 less hectic')).toContain('Day 2 is now relaxed'); expect((await getTrip(user, id)).config.dayPace).toEqual({ 1: 'relaxed' }); expect(await say('make this day less hectic')).toContain('Which day') })
  it('removes, replaces and adds places', async () => {
    const sight = async () => (await getTrip(user, id)).days.flatMap((d) => d.activities).find((a) => a.type === 'sight')!.place!
    const p = await sight(); expect(await say(`Remove ${p.name}`)).toContain('is off the trip')
    expect(JSON.stringify((await getTrip(user, id)).days)).not.toContain(p.id)
    expect(await say('Remove this attraction')).toMatch(/^Which one/)
    expect(await say(`add ${p.name}`)).toContain('is on day'); expect(JSON.stringify((await getTrip(user, id)).days)).toContain(p.id)
    expect(await say('add Narnia Castle Ballroom')).toContain('could not find')
  })
  it('suggests real hotels without prices, and uses a price the traveller enters', async () => {
    const r = await say('Find a better hotel in Hanoi'); expect(r).toContain('5 stars'); expect(r).toContain('cannot see room rates'); expect(r).not.toMatch(/₹/)
    const name = r.match(/• (Hotel .+?),/)![1]; expect(await say(`use ${name}`)).toContain('does not book it')
    let t = await getTrip(user, id); const i = Object.keys(t.selections.hotels!)[0], h = t.selections.hotels![i] as any
    expect(h).toMatchObject({ name, total: null }); expect(h.bookingUrl).toContain(`checkin=${t.stops[+i].checkin}`); expect(t.budget.missing).toContain(name)
    t = await act(user, id, { type: 'chooseStay', stop: +i, perNight: 1000, place: { id: h.placeId, name, kind: 'hotel', lat: h.lat, lng: h.lng, source: 'OpenStreetMap (ODbL)' } })
    const n = t.stops[+i].nights; expect(t.budget.lines.find((l) => l.label === name)).toMatchObject({ amount: 1000 * n, status: 'user_entered' })
    t = await act(user, id, { type: 'addDays', cityId: t.stops[+i].cityId, days: 1 }); expect(t.budget.lines.find((l) => l.label === name)?.amount).toBe(1000 * (n + 1))
    const later = await act(user, id, { type: 'update', patch: { startDate: '2030-05-01' } }); expect(later.selections.hotels![i]).toMatchObject({ name, total: null, checkin: later.stops[+i].checkin }) // the hotel stays, its old price does not
  })
  it('lists savings, applies them on request, and reads allowances and currency', async () => {
    await say('budget 1000 rupees'); expect(await say('Find a cheaper alternative')).toContain('Ways to spend less')
    const before = (await getTrip(user, id)).budget.total; expect(await say('apply savings')).toContain('itinerary itself is unchanged'); expect((await getTrip(user, id)).budget.total).toBeLessThan(before)
    await say('set shopping to ₹20000'); expect((await getTrip(user, id)).allowances.shopping).toBe(20000)
    await say('show it in USD'); const t = await getTrip(user, id); expect(t.config.currency).toBe('USD'); expect(t.config.childrenAges).toEqual([8, 8]); expect(t.allowances.shopping).toBe(250)
  })
  it('changes the party, food, transport and interests', async () => {
    expect(await say('We are now 4 adults')).toContain('4 adults'); expect((await getTrip(user, id)).config).toMatchObject({ adults: 4, childrenAges: [8, 8] })
    await say('add one more child'); expect((await getTrip(user, id)).config.childrenAges).toEqual([8, 8, 8])
    expect(await say('Make it vegetarian')).toContain('vegetarian'); expect((await getTrip(user, id)).config.food).toBe('vegetarian')
    const local = (t: any) => t.budget.lines.find((l: any) => l.category === 'local_transport').basis
    expect(await say('I prefer taxis')).toContain('taxis'); const t = await getTrip(user, id); expect(t.config.transport).toBe('taxi'); expect(local(t)).toContain('2 taxis')
    await say('any food is fine'); await say('We love temples'); expect((await getTrip(user, id)).config.interests).toContain('religious')
  })
  it('adds nights in a new city to the route instead of to the wrong stop', async () => {
    const before = await getTrip(user, id); await say('Add 2 nights in Nha Trang'); const t = await getTrip(user, id)
    expect(t.stops.map((x) => x.name)).toEqual(['Hanoi', 'Da Nang', 'Nha Trang', 'Ho Chi Minh City']); expect(t.stops[2].nights).toBe(2); expect(t.stops[0].nights).toBe(before.stops[0].nights)
  })
  it('lists the flights a trip needs and keeps each fare to its own dates', async () => {
    const r = await say('We fly from Delhi'); expect(r).toContain('DEL to HAN')
    let t = await getTrip(user, id); const out = t.journeys[0]; expect(out).toMatchObject({ id: 'out', key: 'international' }); expect(t.journeys.at(-1)!.id).toBe('back')
    t = await act(user, id, { type: 'setFare', journey: 'out', total: 700 }); const line = () => t.budget.lines.find((l) => l.journey === 'out')
    expect(line()).toMatchObject({ amount: 700, status: 'user_entered' })
    t = await act(user, id, { type: 'update', patch: { adults: 3 } }); expect(line()).toMatchObject({ amount: null, status: 'unknown' })
    await expect(act(user, id, { type: 'setFare', journey: 'leg7', total: 5 })).rejects.toThrow('no longer')
  })
  it('answers food, day and unknown requests plainly', async () => { expect(await say('restaurants near day 2')).toContain('Kitchen'); expect(await say('show day 1')).toContain('Arrive in'); expect(await say('blorp fizz')).toContain('did not follow') })
})
describe('search without any key', () => {
  it('gives fare links and a distance, never a fare', async () => {
    const r: any = await flightSearch(user, flightSearchSchema.parse({ from: 'DEL', to: 'HAN', depart: '2030-03-12', return: '2030-03-21', adults: 2, childrenAges: [8] }))
    expect(r.priced).toBe(false); expect(r.km).toBeGreaterThan(2800); expect(r.km).toBeLessThan(3200); expect(r.links[1].url).toBe('https://www.kayak.com/flights/DEL-HAN/2030-03-12/2030-03-21/2adults/children-8'); expect(JSON.stringify(r)).not.toContain('total')
  })
  it('gives hotels with links and no price fields', async () => {
    const r: any = await hotelSearch(user, hotelSearchSchema.parse({ cityId: 1581130, checkin: '2030-03-12', checkout: '2030-03-14', adults: 2 }))
    expect(r.priced).toBe(false); expect(r.places.length).toBeGreaterThan(3); expect(JSON.stringify(r)).not.toMatch(/perNight|total/)
  })
})
