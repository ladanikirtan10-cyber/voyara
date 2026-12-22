import { body, route } from '@/lib/api'
import { sessionUser } from '@/lib/auth'
import { flightSearch, flightSearchSchema } from '@/lib/trips'
export const POST = route(async (req) => { const b = await body(req, flightSearchSchema); return flightSearch((await sessionUser()).id, b) })
