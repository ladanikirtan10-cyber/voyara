import { z } from 'zod'
import { body, route } from '@/lib/api'
import { aiReady, chat, messages } from '@/lib/assistant'
import { readerId, sessionUser } from '@/lib/auth'
const S = z.object({ message: z.string().trim().min(1).max(4000), tripId: z.uuid().optional() })
export const maxDuration = 300
export const GET = route(async (req) => {
  const id = new URL(req.url).searchParams.get('tripId') ?? undefined
  return { model: aiReady(), messages: await messages(await readerId(), id && z.uuid().parse(id)) }
})
export const POST = route(async (req) => { const b = await body(req, S); return chat((await sessionUser()).id, b.message, b.tripId) }, ['assistant', 80, 600])
