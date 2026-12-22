import { route } from '@/lib/api'
import { currentUser, sessionUser } from '@/lib/auth'
import { city } from '@/lib/geo'
import { shotNear } from '@/lib/photos'
import { createTrip, listTrips } from '@/lib/trips'
export const GET = route(async () => {
  const u = await currentUser()
  // Each trip is shown by the listed destination it starts in; elsewhere there is no picture rather than a wrong one.
  const look = (stops: { cityId: number }[]) => { const c = city(stops?.[0]?.cityId); return c && shotNear(c) }
  return { trips: u ? (await listTrips(u.id)).map((t: any) => ({ ...t, shot: look(t.stops) })) : [] }
})
export const POST = route(async (req) => { const b = await req.json(); return createTrip((await sessionUser()).id, b.config, typeof b.title === 'string' ? b.title : undefined) }, ['trips', 30, 3600])
