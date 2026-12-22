import { z } from 'zod'
import { body, route } from '@/lib/api'
import { route as directions } from '@/lib/providers/routing'
const S = z.object({ mode: z.enum(['drive', 'walk', 'transit']), points: z.array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })).min(2).max(12) })
export const POST = route(async (req) => { const b = await body(req, S); return directions(b.points, b.mode) }, ['route', 300, 600])
