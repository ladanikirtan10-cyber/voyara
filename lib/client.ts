'use client'
import { useCallback, useEffect, useState } from 'react'

export class ApiError extends Error { constructor(message: string, public code: string) { super(message) } }

export async function api<T = any>(url: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const res = await fetch(url, { method, headers: body === undefined ? undefined : { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    .catch(() => { throw new ApiError('You appear to be offline. Check your connection and try again.', 'offline') })
  const j = await res.json().catch(() => ({ error: 'The server sent an unreadable reply.', code: 'internal' }))
  if (!res.ok) throw new ApiError(j.error, j.code)
  return j
}

export function useApi<T = any>(url: string | null) {
  const [s, set] = useState<{ data?: T; error?: ApiError; loading: boolean }>({ loading: !!url })
  const [n, bump] = useState(0)
  useEffect(() => {
    if (!url) return set({ loading: false })
    let live = true
    set((p) => ({ ...p, error: undefined, loading: true }))
    api<T>(url).then((data) => live && set({ data, loading: false }), (error) => live && set({ error, loading: false }))
    return () => { live = false }
  }, [url, n])
  return { ...s, reload: useCallback(() => bump((x) => x + 1), []) }
}

export const money = (n: number, currency: string, digits = 0) =>
  new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency, maximumFractionDigits: digits }).format(n)
export const day = (d: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('en', { ...o, timeZone: 'UTC' }).format(new Date(d.length === 10 ? d + 'T00:00:00Z' : d))
export const duration = (m: number) => (m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h${Math.round(m % 60) ? ` ${Math.round(m % 60)} min` : ''}`)
export const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'AUD', 'CAD', 'SGD', 'CHF', 'CNY', 'AED', 'VND']
