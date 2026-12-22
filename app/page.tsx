import Home from '@/components/Home'
import { DESTINATIONS, isCity } from '@/lib/environments'
import { country, findCity } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
import { shot } from '@/lib/photos'

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const c = country((await searchParams).c ?? '')
  return <Home initial={c ? { code: c.code, name: c.name, lat: c.lat, lng: c.lng, area: c.area } : null}
    places={[
      ...DESTINATIONS.map((d) => ({ id: `d:${d.slug}`, name: d.name, detail: d.tags.join(', '), lat: d.lat, lng: d.lng, country: d.country, where: country(d.country)!.name, photo: shot(d.slug)?.src, shows: shot(d.slug)?.shows, href: isCity(d) ? `/city/${findCity(d.base, d.country)!.id}` : `/destination/${d.slug}` })),
      ...LANDMARKS.map((l) => ({ id: l.slug, name: l.name, detail: `${l.city}, ${country(l.country)!.name}`, lat: l.lat, lng: l.lng, country: l.country, where: country(l.country)!.name, href: `/explore/${l.slug}` })),
    ]} />
}
