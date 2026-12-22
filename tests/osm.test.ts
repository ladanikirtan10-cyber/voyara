import { afterAll, expect, it, vi } from 'vitest'
process.env.PGLITE_DIR = 'memory://osm'
import { nearby } from '@/lib/providers/osm'

const row = (osm_type: string, osm_id: number, name: string, lat: number, lon: number) => ({ osm_type, osm_id, lat, lon, tags: { name, tourism: 'hotel' } })
afterAll(() => vi.unstubAllGlobals())

it('reads hotels from Postpass, nearest first, and drops those outside the radius', async () => {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url)
    return new Response(JSON.stringify({ result: [row('W', 2, 'Further', 48.86, 2.35), row('N', 1, 'Near', 48.8567, 2.3522), row('N', 3, 'Corner of the box', 48.874, 2.379)] }))
  }))
  const got = await nearby({ lat: 48.8566, lng: 2.3522 }, 'hotel', 2000)
  expect(got.map((p) => [p.name, p.id])).toEqual([['Near', 'osm:node/1'], ['Further', 'osm:way/2']])
  expect(calls).toHaveLength(1)
})
