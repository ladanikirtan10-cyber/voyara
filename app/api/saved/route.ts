import { z } from 'zod'
import { body, route } from '@/lib/api'
import { currentUser, sessionUser } from '@/lib/auth'
import { query } from '@/lib/db'
const S = z.object({ id: z.string().max(80), name: z.string().max(200), href: z.string().regex(/^\/[a-z]/).max(200), saved: z.boolean() })
export const GET = route(async () => { const u = await currentUser(); return { saved: u ? (await query('SELECT data FROM saved_locations WHERE user_id=$1 ORDER BY created_at DESC', [u.id])).map((r) => r.data) : [] } })
export const POST = route(async (req) => {
  const b = await body(req, S), u = await sessionUser()
  if (b.saved) await query('INSERT INTO saved_locations (user_id,place_id,data) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [u.id, b.id, JSON.stringify({ id: b.id, name: b.name, href: b.href })])
  else await query('DELETE FROM saved_locations WHERE user_id=$1 AND place_id=$2', [u.id, b.id])
  return { ok: true }
})
