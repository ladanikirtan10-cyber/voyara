import { z } from 'zod'
import { route } from '@/lib/api'
import { reefs } from '@/lib/providers/osm'
const S = z.object({ lat: z.coerce.number().min(-85).max(85), lng: z.coerce.number().min(-180).max(180) })
export const GET = route(async (req) => reefs(S.parse(Object.fromEntries(new URL(req.url).searchParams))))
