import { randomUUID } from 'node:crypto'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
process.env.PGLITE_DIR = 'memory://'
const jar = new Map<string, string>()
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k: string, v: string) => void jar.set(k, v), delete: (k: string) => void jar.delete(k) }) }))
import { changePassword, currentUser, deleteAccount, login, logout, recover, register, renewCode, sessionUser } from '@/lib/auth'
import { query } from '@/lib/db'
import { findCity } from '@/lib/geo'
import { limit } from '@/lib/limit'
import { act, createTrip, listTrips } from '@/lib/trips'

const PW = 'a long enough password'
beforeAll(() => { vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') })) })
beforeEach(() => jar.clear())

describe('accounts', () => {
  it('sets a new password with the recovery code, once, and signs other devices out', async () => {
    const code = await register('a@example.com', PW, 'A')
    expect(code).toMatch(/^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/)
    expect(JSON.stringify(await query('SELECT * FROM users'))).not.toContain(code)
    const other = new Map(jar); jar.clear()
    await expect(recover('a@example.com', 'AAAAA-AAAAA-AAAAA-AAAAA', 'another password', '1')).rejects.toThrow('do not match')
    const next = await recover('a@example.com', code.toLowerCase().replaceAll('-', ' '), 'another password', '1')
    expect(next).not.toBe(code); expect((await currentUser())?.email).toBe('a@example.com')
    jar.clear(); for (const [k, v] of other) jar.set(k, v)
    expect(await currentUser()).toBeNull()
    await expect(recover('a@example.com', code, 'third password', '1')).rejects.toThrow('do not match')
    await expect(login('a@example.com', PW, '1')).rejects.toThrow('incorrect')
    await login('a@example.com', 'another password', '1')
  })
  it('asks for the current password before changing anything', async () => {
    await register('b@example.com', PW, 'B')
    await expect(changePassword('wrong', 'new password 1')).rejects.toThrow('current password')
    await expect(renewCode('wrong')).rejects.toThrow('current password')
    await expect(deleteAccount('wrong')).rejects.toThrow('current password')
    await changePassword(PW, 'new password 1'); expect((await currentUser())?.email).toBe('b@example.com')
  })
  it('brings a guest trip, saved place and messages into the account signed in to', async () => {
    await register('c@example.com', PW, 'C'); await logout()
    const guest = await sessionUser(), tokyo = findCity('Tokyo', 'JP')!
    await createTrip(guest.id, { startDate: '2030-04-01', stops: [{ cityId: tokyo.id, nights: 2 }], adults: 1 })
    await query(`INSERT INTO saved_locations (user_id, place_id, data) VALUES ($1,'x','{}')`, [guest.id])
    await login('c@example.com', PW, '2')
    const me = (await currentUser())!
    expect(await listTrips(me.id)).toHaveLength(1)
    expect(await query('SELECT 1 FROM saved_locations WHERE user_id=$1', [me.id])).toHaveLength(1)
    await deleteAccount(PW)
    expect(await query('SELECT 1 FROM trips WHERE user_id=$1', [me.id])).toHaveLength(0)
    expect(await query('SELECT 1 FROM users WHERE id=$1', [me.id])).toHaveLength(0)
    expect(await currentUser()).toBeNull()
  })
  it('stops guessing, and does not let one visitor lock another out', async () => {
    await register('d@example.com', PW, 'D')
    for (let i = 0; i < 5; i++) await expect(login('d@example.com', 'nope', 'attacker')).rejects.toThrow('incorrect')
    await expect(login('d@example.com', PW, 'attacker')).rejects.toMatchObject({ status: 429 })
    await login('d@example.com', PW, 'home')
  })
})
it('counts requests and starts again when the window ends', async () => {
  for (let i = 0; i < 3; i++) await limit('t', 'me', 3, 1)
  await expect(limit('t', 'me', 3, 1)).rejects.toMatchObject({ status: 429 })
  await limit('t', 'someone else', 3, 1)
  await new Promise((r) => setTimeout(r, 1100)); await limit('t', 'me', 3, 1)
  expect(JSON.stringify(await query('SELECT key FROM rate_limits'))).not.toContain('someone')
})
it('adds several places in one step and can clear a budget', async () => {
  const u = randomUUID(), tokyo = findCity('Tokyo', 'JP')!; await query('INSERT INTO users (id) VALUES ($1)', [u])
  const { id } = await createTrip(u, { startDate: '2030-04-01', stops: [{ cityId: tokyo.id, nights: 3 }], adults: 1, budget: 1000 })
  const places = [1, 2].map((n) => ({ id: `osm:n${n}`, name: `Spot ${n}`, lat: tokyo.lat + n / 500, lng: tokyo.lng, kind: 'sight' as const, source: 'OpenStreetMap' }))
  const t = await act(u, id, { type: 'addPlaces', places: places as any })
  expect(t.config.include).toEqual(expect.arrayContaining(['osm:n1', 'osm:n2']))
  expect((await act(u, id, { type: 'update', patch: { budget: null } })).config.budget).toBeUndefined()
})
