import { z } from 'zod'
import { route } from '@/lib/api'
import { forecast, season } from '@/lib/providers/weather'
const S = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) })
export const GET = route(async (req) => {
  const at = S.parse(Object.fromEntries(new URL(req.url).searchParams))
  const [f, s] = await Promise.allSettled([forecast(at), season(at)])
  if (f.status === 'rejected' && s.status === 'rejected') throw f.reason
  return { forecast: f.status === 'fulfilled' ? f.value : null, season: s.status === 'fulfilled' ? s.value : null }
})
