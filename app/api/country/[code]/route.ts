import { route } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { citiesOf, country, findCity } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
export const GET = route(async (_r, { code }) => {
  const c = country(code)
  if (!c) throw new AppError('not_found', 'Unknown country.', 404)
  const marks = LANDMARKS.filter((l) => l.country === c.code)
  const base = [...new Set(marks.map((l) => l.city))].flatMap((n) => findCity(n, c.code) ?? [])
  const cities = [...base, ...citiesOf(c.code, 8).filter((x) => !base.some((b) => b.id === x.id))].slice(0, 8)
  return { country: c, cities, landmarks: marks.map(({ slug, name, city }) => ({ slug, name, city })) }
})
