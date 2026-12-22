import { route } from '@/lib/api'
import { search, searchAirports } from '@/lib/geo'
export const GET = route(async (req) => {
  const p = new URL(req.url).searchParams, q = (p.get('q') ?? '').slice(0, 80)
  return p.get('type') === 'airport' ? { hits: q.length > 1 ? searchAirports(q) : [] } : { hits: search(q, 8, p.get('only') === 'city') }
})
