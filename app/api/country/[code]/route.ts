import { route } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { citiesOf, country, findCity } from '@/lib/geo'
import { DESTINATIONS, isCity } from '@/lib/environments'
import { LANDMARKS } from '@/lib/landmarks'
export const GET = route(async (_r, { code }) => {
  const c = country(code)
  if (!c) throw new AppError('not_found', 'Unknown country.', 404)
  const marks = LANDMARKS.filter((l) => l.country === c.code)
  const base = [...new Set(marks.map((l) => l.city))].flatMap((n) => findCity(n, c.code) ?? [])
  const cities = [...base, ...citiesOf(c.code, 8).filter((x) => !base.some((b) => b.id === x.id))].slice(0, 8)
  const destinations = DESTINATIONS.filter((d) => d.country === c.code).map((d) => ({ slug: d.slug, name: d.name, view: d.view, tags: d.tags, lat: d.lat, lng: d.lng, href: isCity(d) ? `/city/${findCity(d.base, d.country)!.id}` : `/destination/${d.slug}` }))
  return { country: c, cities, destinations, landmarks: marks.map(({ slug, name, city }) => ({ slug, name, city })) }
})
