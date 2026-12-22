import { body, route } from '@/lib/api'
import { sessionUser } from '@/lib/auth'
import { act, actionSchema, deleteTrip, getTrip } from '@/lib/trips'
export const GET = route(async (_r, { id }) => getTrip((await sessionUser()).id, id))
export const POST = route(async (req, { id }) => { const a = await body(req, actionSchema); return act((await sessionUser()).id, id, a) })
export const DELETE = route(async (_r, { id }) => deleteTrip((await sessionUser()).id, id))
