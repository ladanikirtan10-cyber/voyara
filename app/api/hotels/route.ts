import { body, route } from '@/lib/api'
import { sessionUser } from '@/lib/auth'
import { hotelsReady } from '@/lib/providers/hotels'
import { hotelSearch, hotelSearchSchema } from '@/lib/trips'
export const POST = route(async (req) => { const b = await body(req, hotelSearchSchema); return hotelSearch(b.tripId || hotelsReady() ? (await sessionUser()).id : '', b) }, ['hotels', 60, 600])
