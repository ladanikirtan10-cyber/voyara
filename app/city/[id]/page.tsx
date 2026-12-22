import { cache } from 'react'
import { notFound } from 'next/navigation'
import Explorer from '@/components/Explorer'
import { cityScene } from '@/lib/environments'
import { country, haversineKm } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
import { photorealKey } from '@/lib/photoreal'
import { isWide, place, where } from '@/lib/places'
type P = { params: Promise<{ id: string }>; searchParams: Promise<{ arrive?: string }> }
const load = cache((id: string) => place(+id))
export const generateMetadata = async ({ params }: P) => ({ title: (await load((await params).id).catch(() => undefined))?.name })
/** Any town, village, island, park or region on Earth, whichever gazetteer its id comes from. */
export default async function Page({ params, searchParams }: P) {
  const c = await load((await params).id)
  if (!c) notFound()
  const d = cityScene(c.name, c.country), km = c.km ?? 0, wide = isWide(c)
  // Wide enough to show the whole place, close enough to stand in a village.
  const zoom = d?.zoom ?? (km ? Math.min(14, Math.max(5.5, Math.log2((29_000 * Math.cos((c.lat * Math.PI) / 180)) / km))) : 13.4)
  return <Explorer kind="city" id={String(c.id)} name={c.name} cityId={c.id} cityName={c.name} country={{ code: c.country, name: country(c.country)?.name ?? c.country }} at={d ? { lat: d.lat, lng: d.lng } : { lat: c.lat, lng: c.lng }} zoom={zoom} pitch={d?.pitch ?? (wide ? 45 : 60)} bearing={d?.bearing} range={Math.max(4000, Math.min(60_000, km * 1500))} tags={d?.tags} view={d?.view}
    what={c.kind && [c.kind[0].toUpperCase() + c.kind.slice(1), where(c)].join(', ')} wide={wide} reach={km ? Math.max(5000, Math.min(25_000, km * 1000)) : undefined}
    arrive={!!(await searchParams).arrive} landmarks={LANDMARKS.filter((l) => l.country === c.country && haversineKm(l, c) < Math.max(c.id > 0 && !c.kind ? 160 : 60, km)).sort((a, b) => haversineKm(a, c) - haversineKm(b, c))} photoreal={photorealKey()} />
}
