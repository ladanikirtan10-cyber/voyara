import { cached } from '../cache'
import { getJson } from '../http'
import type { LatLng } from '../types'

export async function forecast(at: LatLng) {
  return cached(`wx:${at.lat.toFixed(2)},${at.lng.toFixed(2)}`, 3 * 3600, async () => {
    const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${at.lat}&longitude=${at.lng}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&current=temperature_2m,weather_code&timezone=auto&forecast_days=7`, {}, 'Open-Meteo')
    return {
      now: { temp: j.current.temperature_2m as number, code: j.current.weather_code as number },
      days: (j.daily.time as string[]).map((date, i) => ({
        date, code: j.daily.weather_code[i] as number, max: j.daily.temperature_2m_max[i] as number,
        min: j.daily.temperature_2m_min[i] as number, rain: j.daily.precipitation_probability_max[i] as number | null,
      })),
    }
  })
}

export function seasonFromDaily(time: string[], tmax: (number | null)[], rain: (number | null)[]) {
  const m = Array.from({ length: 12 }, () => ({ t: 0, r: 0, n: 0 }))
  time.forEach((d, i) => { const x = m[+d.slice(5, 7) - 1]; if (tmax[i] == null) return; x.t += tmax[i]!; x.r += rain[i] ?? 0; x.n++ })
  const years = Math.max(1, new Set(time.map((d) => d.slice(0, 4))).size)
  const months = m.map((x, i) => ({ month: i + 1, high: x.n ? x.t / x.n : 0, rain: x.r / years }))
  // Comfort: distance from a 24° high plus a rain penalty. Transparent, not editorial.
  const best = [...months].sort((a, b) => Math.abs(a.high - 24) + a.rain / 25 - (Math.abs(b.high - 24) + b.rain / 25)).slice(0, 4).map((x) => x.month).sort((a, b) => a - b)
  return { months, best }
}

export async function season(at: LatLng) {
  const y = new Date().getUTCFullYear()
  return cached(`season:${at.lat.toFixed(1)},${at.lng.toFixed(1)}:${y}`, 90 * 86400, async () => {
    const j = await getJson(`https://archive-api.open-meteo.com/v1/archive?latitude=${at.lat}&longitude=${at.lng}&start_date=${y - 3}-01-01&end_date=${y - 1}-12-31&daily=temperature_2m_max,precipitation_sum&timezone=auto`, {}, 'Open-Meteo')
    return seasonFromDaily(j.daily.time, j.daily.temperature_2m_max, j.daily.precipitation_sum)
  })
}

/** Metres above sea level, from the Copernicus 90 m model Open-Meteo serves. */
export async function heights(pts: LatLng[]): Promise<number[]> {
  if (!pts.length) return []
  const f = (k: 'lat' | 'lng') => pts.map((p) => p[k].toFixed(4)).join(',')
  return (await cached(`ele:${f('lat')}:${f('lng')}`, 365 * 86400, async () => (await getJson(`https://api.open-meteo.com/v1/elevation?latitude=${f('lat')}&longitude=${f('lng')}`, {}, 'Open-Meteo')).elevation as number[])).value
}
