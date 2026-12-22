import { cached } from '../cache'
import { getJson } from '../http'

export type Rates = { base: string; date: string; rates: Record<string, number>; source: string }

/** Units of each currency per 1 unit of `base`. */
export async function rates(base: string): Promise<Rates> {
  const { value } = await cached(`fx2:${base}`, 12 * 3600, async () => {
    const j = await getJson<{ date: string; quote: string; rate: number }[]>(`https://api.frankfurter.dev/v2/rates?base=${encodeURIComponent(base)}`, {}, 'Frankfurter')
    return { base, date: j[0]?.date ?? '', rates: { ...Object.fromEntries(j.map((r) => [r.quote, r.rate])), [base]: 1 } as Record<string, number>, source: 'Frankfurter (central bank reference rates)' }
  })
  return value
}
