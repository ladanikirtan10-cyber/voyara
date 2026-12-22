import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { cookies } from 'next/headers'
import { query } from './db'
import { AppError } from './errors'
import { clearLimit, limit } from './limit'

const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>
const COOKIE = 'voyara_session'
const DAYS = 30
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export type User = { id: string; email: string | null; name: string | null }

export async function hashPassword(pw: string) {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await kdf(pw, salt, 64)).toString('hex')}`
}
export async function verifyPassword(pw: string, stored: string) {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(await kdf(pw, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'))
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  const [u] = await query<User>(
    'SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at > now()',
    [sha(token)],
  )
  return u ?? null
}

async function startSession(userId: string) {
  const token = randomBytes(32).toString('base64url')
  await query('INSERT INTO sessions VALUES ($1,$2,$3)', [sha(token), userId, new Date(Date.now() + DAYS * 864e5)])
  ;(await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: DAYS * 86400,
  })
}

/** Whose data a read may show. Reading never starts a session: pages read several things at once, and the last new session would hide a trip saved under another. */
export const readerId = async () => (await currentUser())?.id ?? '00000000-0000-0000-0000-000000000000'

/** Signed-in user, or a new anonymous guest so trips can be planned before registering. */
export async function sessionUser(): Promise<User> {
  const u = await currentUser()
  if (u) return u
  const id = randomUUID()
  await query('INSERT INTO users (id) VALUES ($1)', [id])
  await startSession(id)
  return { id, email: null, name: null }
}

/** 100 random bits in letters that are hard to misread. Shown once; only its digest is kept. */
function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTVWXYZ23456789', out: string[] = []
  while (out.length < 20) for (const b of randomBytes(32)) if (b < 240 && out.length < 20) out.push(abc[b % 30])
  return out.join('').replace(/(.{5})(?=.)/g, '$1-')
}
const codeHash = (code: string) => sha(`recovery:${code.toUpperCase().replace(/[^A-Z0-9]/g, '')}`)

export async function register(email: string, password: string, name: string) {
  const [taken] = await query('SELECT 1 FROM users WHERE email=$1', [email])
  if (taken) throw new AppError('email_taken', 'An account with this email already exists.', 409)
  const hash = await hashPassword(password), code = newCode()
  const guest = await currentUser()
  let id = guest && !guest.email ? guest.id : null // upgrading a guest keeps their trips
  if (id) await query('UPDATE users SET email=$2, password_hash=$3, name=$4, recovery_hash=$5 WHERE id=$1', [id, email, hash, name, codeHash(code)])
  else {
    id = randomUUID()
    await query('INSERT INTO users (id,email,password_hash,name,recovery_hash) VALUES ($1,$2,$3,$4,$5)', [id, email, hash, name, codeHash(code)])
  }
  await logout()
  await startSession(id)
  return code
}

/** What a guest made in this browser joins the account they sign in to. */
async function adopt(id: string) {
  const guest = await currentUser()
  if (!guest || guest.email) return
  await query('UPDATE trips SET user_id=$1 WHERE user_id=$2', [id, guest.id])
  await query('UPDATE ai_messages SET user_id=$1 WHERE user_id=$2', [id, guest.id])
  await query('INSERT INTO saved_locations (user_id, place_id, data) SELECT $1, place_id, data FROM saved_locations WHERE user_id=$2 ON CONFLICT DO NOTHING', [id, guest.id])
}
// Compared against when no account has the address, so the answer takes as long either way.
const NOBODY = `${'0'.repeat(32)}:${'0'.repeat(128)}`

export async function login(email: string, password: string, from: string) {
  await limit('login', `${email}|${from}`, 5, 900)
  await limit('login-all', email, 40, 900) // the same account tried from many addresses
  const [u] = await query('SELECT id, password_hash FROM users WHERE email=$1', [email])
  if (!(await verifyPassword(password, u?.password_hash ?? NOBODY)) || !u) throw new AppError('bad_credentials', 'Email or password is incorrect.', 401)
  await clearLimit('login', `${email}|${from}`)
  await adopt(u.id)
  await logout()
  await startSession(u.id)
}

async function confirmed(password: string): Promise<User> {
  const u = await currentUser()
  if (!u?.email) throw new AppError('signed_out', 'Sign in first.', 401)
  await limit('confirm', u.id, 8, 900)
  const [r] = await query('SELECT password_hash FROM users WHERE id=$1', [u.id])
  if (!(await verifyPassword(password, r.password_hash))) throw new AppError('bad_credentials', 'That is not your current password.', 401)
  return u
}

/** Sets a new password with the recovery code, which is then replaced. Every other device is signed out. */
export async function recover(email: string, code: string, password: string, from: string) {
  await limit('recover', `${email}|${from}`, 5, 900)
  await limit('recover-all', email, 20, 900)
  const [u] = await query('SELECT id, recovery_hash FROM users WHERE email=$1', [email])
  if (!u?.recovery_hash || !timingSafeEqual(Buffer.from(u.recovery_hash), Buffer.from(codeHash(code)))) throw new AppError('bad_code', 'That email and recovery code do not match.', 401)
  const next = newCode()
  await query('UPDATE users SET password_hash=$2, recovery_hash=$3 WHERE id=$1', [u.id, await hashPassword(password), codeHash(next)])
  await query('DELETE FROM sessions WHERE user_id=$1', [u.id])
  await adopt(u.id)
  await startSession(u.id)
  return next
}
export async function changePassword(current: string, next: string) {
  const u = await confirmed(current)
  await query('UPDATE users SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(next)])
  await query('DELETE FROM sessions WHERE user_id=$1', [u.id])
  await startSession(u.id)
}
export async function renewCode(password: string) {
  const u = await confirmed(password), code = newCode()
  await query('UPDATE users SET recovery_hash=$2 WHERE id=$1', [u.id, codeHash(code)])
  return code
}
/** Removes the account and everything tied to it: trips, searches, messages and saved places. */
export async function deleteAccount(password: string) {
  const u = await confirmed(password)
  await query(`DELETE FROM price_records WHERE search_id IN (SELECT id FROM hotel_searches WHERE user_id=$1 UNION SELECT id FROM flight_searches WHERE user_id=$1)`, [u.id])
  await query('DELETE FROM users WHERE id=$1', [u.id])
  ;(await cookies()).delete(COOKIE)
}

export async function logout() {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token) await query('DELETE FROM sessions WHERE token_hash=$1', [sha(token)])
  jar.delete(COOKIE)
}
