import { body, route } from '@/lib/api'
import { getPreferences, preferencesSchema } from '@/lib/assistant'
import { readerId, sessionUser } from '@/lib/auth'
import { query } from '@/lib/db'
export const GET = route(async () => getPreferences(await readerId()))
export const POST = route(async (req) => {
  const b = await body(req, preferencesSchema)
  await query('INSERT INTO user_preferences VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET data=$2', [(await sessionUser()).id, JSON.stringify(b)])
  return b
})
