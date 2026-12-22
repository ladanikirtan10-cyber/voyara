import { body, route } from '@/lib/api'
import { sessionUser } from '@/lib/auth'
import { flightsReady } from '@/lib/providers/flights'
import { flightSearch, flightSearchSchema } from '@/lib/trips'
export const POST = route(async (req) => { const b = await body(req, flightSearchSchema); return flightSearch(b.tripId || flightsReady() ? (await sessionUser()).id : '', b) }, ['flights', 60, 600])
