import { country } from '@/lib/geo'
import { FEATURED, LANDMARKS } from '@/lib/landmarks'
import Home from '@/components/Home'

export default async function Page({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const c = country((await searchParams).c ?? '')
  return <Home initial={c ? { code: c.code, name: c.name, lat: c.lat, lng: c.lng, area: c.area } : null}
    featured={FEATURED.slice(0, 7).map((x) => { const k = country(x)!; return { code: k.code, name: k.name, lat: k.lat, lng: k.lng, area: k.area } })}
    markers={LANDMARKS.map((l) => ({ id: l.slug, name: l.name, detail: `${l.city}, ${country(l.country)!.name}`, lat: l.lat, lng: l.lng, country: l.country }))} />
}
