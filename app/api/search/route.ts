import { route } from '@/lib/api'
import { searchAirports } from '@/lib/geo'
import { find, suggest } from '@/lib/places'
/** Typing suggests from the built-in list and GeoNames. `full=1` is a submitted search of every gazetteer, as Nominatim's rules require. */
export const GET = route(async (req) => {
  const p = new URL(req.url).searchParams, q = (p.get('q') ?? '').slice(0, 120)
  if (p.get('type') === 'airport') return { hits: q.length > 1 ? searchAirports(q) : [] }
  return p.get('full') ? find(q) : { hits: await suggest(q) }
})
