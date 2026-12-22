import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { cookies } from 'next/headers'
import { query } from './db'
import { AppError } from './errors'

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

/** Signed-in user, or a new anonymous guest so trips can be planned before registering. */
export async function sessionUser(): Promise<User> {
  const u = await currentUser()
  if (u) return u
  const id = randomUUID()
  await query('INSERT INTO users (id) VALUES ($1)', [id])
  await startSession(id)
  return { id, email: null, name: null }
}

export async function register(email: string, password: string, name: string) {
  const [taken] = await query('SELECT 1 FROM users WHERE email=$1', [email])
  if (taken) throw new AppError('email_taken', 'An account with this email already exists.', 409)
  const hash = await hashPassword(password)
  const guest = await currentUser()
  let id = guest && !guest.email ? guest.id : null // upgrading a guest keeps their trips
  if (id) await query('UPDATE users SET email=$2, password_hash=$3, name=$4 WHERE id=$1', [id, email, hash, name])
  else {
    id = randomUUID()
    await query('INSERT INTO users (id,email,password_hash,name) VALUES ($1,$2,$3,$4)', [id, email, hash, name])
  }
  await logout()
  await startSession(id)
}

const attempts = new Map<string, { n: number; until: number }>()

export async function login(email: string, password: string) {
  const a = attempts.get(email)
  if (a && a.n >= 5 && a.until > Date.now()) throw new AppError('rate_limited', 'Too many attempts. Try again in 15 minutes.', 429)
  const [u] = await query('SELECT id, password_hash FROM users WHERE email=$1', [email])
  if (!u || !(await verifyPassword(password, u.password_hash))) {
    attempts.set(email, { n: a && a.until > Date.now() ? a.n + 1 : 1, until: Date.now() + 15 * 60_000 })
    throw new AppError('bad_credentials', 'Email or password is incorrect.', 401)
  }
  attempts.delete(email)
  const guest = await currentUser()
  if (guest && !guest.email) await query('UPDATE trips SET user_id=$1 WHERE user_id=$2', [u.id, guest.id])
  await logout()
  await startSession(u.id)
}

export async function logout() {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token) await query('DELETE FROM sessions WHERE token_hash=$1', [sha(token)])
  jar.delete(COOKIE)
}
