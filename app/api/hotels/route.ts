import { body, route } from '@/lib/api'
import { sessionUser } from '@/lib/auth'
import { hotelSearch, hotelSearchSchema } from '@/lib/trips'
export const POST = route(async (req) => { const b = await body(req, hotelSearchSchema); return hotelSearch((await sessionUser()).id, b) })
