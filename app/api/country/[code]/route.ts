import { route } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { citiesOf, country, findCity } from '@/lib/geo'
import { DESTINATIONS, isCity } from '@/lib/environments'
import { LANDMARKS } from '@/lib/landmarks'
import { countryTowns } from '@/lib/places'
export const GET = route(async (_r, { code }) => {
  const c = country(code)
  if (!c) throw new AppError('not_found', 'Unknown country.', 404)
  const marks = LANDMARKS.filter((l) => l.country === c.code)
  const base = [...new Set(marks.map((l) => l.city))].flatMap((n) => findCity(n, c.code) ?? [])
  // Towns travellers visit come before the largest cities, wherever the travel guide lists them.
  const guide = base.length < 6 ? await countryTowns(c.code) : []
  const cities = [...new Map([...base, ...guide.sort((a, b) => b.fame - a.fame).slice(0, 6), ...citiesOf(c.code, 8)].map((x) => [x.id, x])).values()].slice(0, 8)
  const destinations = DESTINATIONS.filter((d) => d.country === c.code).map((d) => ({ slug: d.slug, name: d.name, view: d.view, tags: d.tags, lat: d.lat, lng: d.lng, href: isCity(d) ? `/city/${findCity(d.base, d.country)!.id}` : `/destination/${d.slug}` }))
  return { country: c, cities, destinations, landmarks: marks.map(({ slug, name, city }) => ({ slug, name, city })) }
})
