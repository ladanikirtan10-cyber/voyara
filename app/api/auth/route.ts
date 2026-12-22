import { z } from 'zod'
import { body, route } from '@/lib/api'
import { changePassword, currentUser, deleteAccount, login, logout, recover, register, renewCode } from '@/lib/auth'
import { caller, limit } from '@/lib/limit'
const email = z.email().max(200).transform((e) => e.toLowerCase()), password = z.string().min(1).max(200), fresh = z.string().min(10, 'Use at least 10 characters').max(200)
const S = z.discriminatedUnion('action', [
  z.object({ action: z.literal('login'), email, password }),
  z.object({ action: z.literal('register'), email, password: fresh, name: z.string().trim().min(1).max(80) }),
  z.object({ action: z.literal('recover'), email, code: z.string().min(10).max(60), password: fresh }),
  z.object({ action: z.literal('password'), password, next: fresh }),
  z.object({ action: z.literal('code'), password }),
  z.object({ action: z.literal('delete'), password }),
  z.object({ action: z.literal('logout') }),
])
export const GET = route(async () => { const u = await currentUser(); return { user: u?.email ? { email: u.email, name: u.name } : null } })
/** `code` in a reply is a new recovery code. It is shown once and cannot be read again. */
export const POST = route(async (req) => {
  const b = await body(req, S), from = caller(req)
  switch (b.action) {
    case 'login': await limit('login-from', from, 40, 900); await login(b.email, b.password, from); break
    case 'register': await limit('register', from, 10, 3600); return { ok: true, code: await register(b.email, b.password, b.name) }
    case 'recover': await limit('login-from', from, 40, 900); return { ok: true, code: await recover(b.email, b.code, b.password, from) }
    case 'password': await changePassword(b.password, b.next); break
    case 'code': return { ok: true, code: await renewCode(b.password) }
    case 'delete': await deleteAccount(b.password); break
    default: await logout()
  }
  return { ok: true }
})
