import { notFound } from 'next/navigation'
import Explorer from '@/components/Explorer'
import { DESTINATIONS } from '@/lib/environments'
import { country, findCity, haversineKm } from '@/lib/geo'
import { landmark, LANDMARKS } from '@/lib/landmarks'
import { photorealKey } from '@/lib/photoreal'
type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ arrive?: string }> }
export const generateMetadata = async ({ params }: P) => ({ title: landmark((await params).slug)?.name })
export default async function Page({ params, searchParams }: P) {
  const l = landmark((await params).slug)
  if (!l) notFound()
  const base = findCity(l.city, l.country)
  // A landmark inside a listed destination shares its environment; anywhere else is measured.
  const d = DESTINATIONS.filter((x) => x.country === l.country && haversineKm(x, l) < 30).sort((a, b) => haversineKm(a, l) - haversineKm(b, l))[0]
  // Camera range in metres to a web-map zoom at this latitude.
  const zoom = Math.min(16.6, Math.log2((40075016 * Math.cos((l.lat * Math.PI) / 180)) / l.range) + 0.6)
  return <Explorer kind="landmark" id={l.slug} name={l.name} cityId={base?.id} cityName={l.city} country={{ code: l.country, name: country(l.country)!.name }} at={{ lat: l.lat, lng: l.lng }} zoom={zoom} pitch={l.pitch} range={l.range} tags={d?.tags} category={l.category}
    arrive={!!(await searchParams).arrive} landmarks={LANDMARKS.filter((x) => x.slug === l.slug || (x.country === l.country && haversineKm(l, x) < 60))} photoreal={photorealKey()} />
}
