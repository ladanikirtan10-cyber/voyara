import { z } from 'zod'
import { route } from '@/lib/api'
import { classify } from '@/lib/environments'
import { biggestNear } from '@/lib/geo'
import { signals } from '@/lib/providers/osm'
const S = z.object({ lat: z.coerce.number().min(-85).max(85), lng: z.coerce.number().min(-180).max(180), category: z.string().max(30).optional() })
/** Characteristics of any place without a curated entry, measured from open map data. */
export const GET = route(async (req) => {
  const q = S.parse(Object.fromEntries(new URL(req.url).searchParams))
  const measured = { ...(await signals(q)), population: biggestNear(q)?.population, category: q.category }
  return { tags: classify(measured), measured }
})
