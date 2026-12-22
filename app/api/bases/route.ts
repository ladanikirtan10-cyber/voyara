import { z } from 'zod'
import { route } from '@/lib/api'
import { AppError } from '@/lib/errors'
import { country } from '@/lib/geo'
import { landmark } from '@/lib/landmarks'
import { bases, destinationPlace, place, townFor } from '@/lib/places'
import { stopsFor } from '@/lib/reader'
const S = z.object({ type: z.enum(['country', 'destination', 'landmark', 'city', 'place']), id: z.string().max(40), nights: z.coerce.number().int().min(1).max(30).default(6) })
/** Where to stay for something that is not one town: a country, a region or a landmark. */
export const GET = route(async (req) => {
  const { type, id, nights } = S.parse(Object.fromEntries(new URL(req.url).searchParams))
  let stops: { city: { id: number; name: string; country: string; lat: number; lng: number }; nights: number }[] = []
  if (type === 'country' && country(id)) stops = (await stopsFor({ countries: [country(id)!.code], cities: [], landmarks: [] }, nights)).stops
  else if (type === 'landmark') { const l = landmark(id), t = l && townFor(l); if (t) stops = [{ city: t, nights }] }
  else if (type !== 'country') { const c = type === 'destination' ? await destinationPlace(id) : await place(+id); if (c) stops = (await bases(c, nights)).stops }
  if (!stops.length) throw new AppError('not_found', 'No town to stay in was found there. Search for a town by name instead.', 404)
  return { stops: stops.map((s) => ({ cityId: s.city.id, name: s.city.name, nights: s.nights, lat: s.city.lat, lng: s.city.lng })) }
}, ['bases', 100, 600])
