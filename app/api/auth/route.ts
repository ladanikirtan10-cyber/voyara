import { z } from 'zod'
import { body, route } from '@/lib/api'
import { currentUser, login, logout, register } from '@/lib/auth'
const email = z.email().max(200).transform((e) => e.toLowerCase())
const S = z.discriminatedUnion('action', [
  z.object({ action: z.literal('login'), email, password: z.string().min(1).max(200) }),
  z.object({ action: z.literal('register'), email, password: z.string().min(10, 'Use at least 10 characters').max(200), name: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal('logout') }),
])
export const GET = route(async () => { const u = await currentUser(); return { user: u?.email ? { email: u.email, name: u.name } : null } })
export const POST = route(async (req) => {
  const b = await body(req, S)
  if (b.action === 'login') await login(b.email, b.password)
  else if (b.action === 'register') await register(b.email, b.password, b.name)
  else await logout()
  return { ok: true }
})
