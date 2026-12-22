import { body, route } from '@/lib/api'
import { readerId, sessionUser } from '@/lib/auth'
import { act, actionSchema, deleteTrip, getTrip } from '@/lib/trips'
export const GET = route(async (_r, { id }) => getTrip(await readerId(), id))
export const POST = route(async (req, { id }) => { const a = await body(req, actionSchema); return act((await sessionUser()).id, id, a) }, ['edits', 300, 600])
export const DELETE = route(async (_r, { id }) => deleteTrip(await readerId(), id))
