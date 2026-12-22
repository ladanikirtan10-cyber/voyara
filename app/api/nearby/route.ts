import { z } from 'zod'
import { route } from '@/lib/api'
import { nearby } from '@/lib/providers/osm'
const S = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180), kind: z.enum(['sight', 'restaurant', 'hotel']), radius: z.coerce.number().int().min(200).max(12000).default(1500) })
export const GET = route(async (req) => {
  const q = S.parse(Object.fromEntries(new URL(req.url).searchParams))
  return { places: await nearby(q, q.kind, q.radius, 30) }
})
