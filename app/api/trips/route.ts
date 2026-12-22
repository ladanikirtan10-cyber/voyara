import { route } from '@/lib/api'
import { currentUser, sessionUser } from '@/lib/auth'
import { createTrip, listTrips } from '@/lib/trips'
export const GET = route(async () => { const u = await currentUser(); return { trips: u ? await listTrips(u.id) : [] } })
export const POST = route(async (req) => { const b = await req.json(); return createTrip((await sessionUser()).id, b.config, typeof b.title === 'string' ? b.title : undefined) })
