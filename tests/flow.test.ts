import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
process.env.PGLITE_DIR = 'memory://'
import { runTools, toolSpecs } from '@/lib/assistant'
import { query } from '@/lib/db'
import { findCity } from '@/lib/geo'
import { act, createTrip, getTrip, hotelSearch, hotelSearchSchema } from '@/lib/trips'

const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200 })
const user = randomUUID(), other = randomUUID(), tokyo = findCity('Tokyo', 'JP')!
let id = ''
beforeAll(async () => {
  await query('INSERT INTO users (id) VALUES ($1),($2)', [user, other])
  // Providers are stubbed at the network edge; everything above it is the real code.
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.includes('frankfurter')) return json([{ date: '2027-01-01', quote: 'INR', rate: 80 }])
    if (url.includes('/data/hotels')) return json({ data: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }] })
    if (url.includes('/hotels/rates')) return json({ data: ['a', 'b'].map((h, i) => ({ hotelId: h, roomTypes: [{ offerId: h, rates: [{ name: 'Twin', retailRate: { total: [{ amount: 600 - i * 200, currency: 'USD' }] } }] }] })) })
    throw new Error('offline')
  }))
  process.env.LITEAPI_KEY = 'sand_x'
  id = (await createTrip(user, { startDate: '2030-04-01', stops: [{ cityId: tokyo.id, nights: 3 }], adults: 2 })).id
})

describe('trip flow', () => {
  it('still plans, with labelled estimates, when map services are down', async () => {
    const t = await getTrip(user, id)
    expect(t.days).toHaveLength(4)
    expect(t.days.flatMap((d) => d.activities).some((a) => a.travel?.basis === 'straight-line estimate')).toBe(true)
  })
  it('keeps trips private', async () => { await expect(getTrip(other, id)).rejects.toThrow('not found'); await expect(act(other, id, { type: 'rename', title: 'x' })).rejects.toThrow('not found') })
  it('only accepts offers it recorded itself, then flows into the budget and out again when dates change', async () => {
    const found = await hotelSearch(user, hotelSearchSchema.parse({ cityId: tokyo.id, checkin: '2030-04-01', checkout: '2030-04-04', adults: 2, tripId: id, key: '0' }))
    if (!found.priced) throw new Error('expected prices')
    const offers = found.offers
    await expect(act(user, id, { type: 'selectHotel', stop: 0, offerId: 'forged' })).rejects.toThrow('no longer')
    const t = await act(user, id, { type: 'selectHotel', stop: 0, offerId: offers[0].offerId })
    expect(t.budget.lines.find((l) => l.category === 'hotels')).toMatchObject({ amount: 600, status: 'test_quote' })
    const longer = await act(user, id, { type: 'addDays', cityId: tokyo.id, days: 1 })
    expect(longer.days).toHaveLength(5); expect(longer.selections.hotels?.[0]).toBeUndefined()
  })
  it('removes a place and keeps it out', async () => {
    const p = (await getTrip(user, id)).days.flatMap((d) => d.activities).find((a) => a.type === 'sight')!.place!
    expect(JSON.stringify((await act(user, id, { type: 'removePlace', placeId: p.id })).days)).not.toContain(p.id)
  })
})

describe('assistant loop', () => {
  it('exposes a JSON schema for every tool', () => { for (const t of toolSpecs()) expect(t.parameters.type).toBe('object') })
  it('runs tool calls against the real trip and feeds results and errors back', async () => {
    const seen: any[] = []
    const script = [
      [{ type: 'function_call', call_id: '1', name: 'set_allowance', arguments: '{"category":"shopping","amount":250}' }, { type: 'function_call', call_id: '2', name: 'nope', arguments: '{}' }],
      [{ type: 'message', content: [{ type: 'output_text', text: 'Done.' }] }],
    ]
    const ctx = { userId: user, tripId: id, found: new Map(), changed: false }
    const reply = await runTools([], ctx, async (input) => { seen.push(structuredClone(input)); return { output: script.shift()! } })
    expect(reply).toBe('Done.'); expect(ctx.changed).toBe(true)
    expect((await getTrip(user, id)).allowances.shopping).toBe(250)
    const outs = seen[1].filter((x: any) => x.type === 'function_call_output'); expect(outs).toHaveLength(2); expect(outs[1].output).toContain('Unknown tool')
  })
})
