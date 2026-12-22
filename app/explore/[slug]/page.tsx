import { notFound } from 'next/navigation'
import Explorer from '@/components/Explorer'
import { country, findCity, haversineKm } from '@/lib/geo'
import { landmark, LANDMARKS } from '@/lib/landmarks'
type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ arrive?: string }> }
export const generateMetadata = async ({ params }: P) => ({ title: landmark((await params).slug)?.name })
export default async function Page({ params, searchParams }: P) {
  const l = landmark((await params).slug)
  if (!l) notFound()
  const base = findCity(l.city, l.country)
  // Camera range in metres to a web-map zoom at this latitude.
  const zoom = Math.min(16.6, Math.log2((40075016 * Math.cos((l.lat * Math.PI) / 180)) / l.range) + 0.6)
  return <Explorer kind="landmark" id={l.slug} name={l.name} cityId={base?.id} cityName={l.city} country={{ code: l.country, name: country(l.country)!.name }} at={{ lat: l.lat, lng: l.lng }} zoom={zoom} pitch={l.pitch} range={l.range}
    arrive={!!(await searchParams).arrive} landmarks={LANDMARKS.filter((x) => x.slug === l.slug || (x.country === l.country && haversineKm(l, x) < 60))} tilesKey={process.env.GOOGLE_MAP_TILES_BROWSER_KEY || undefined} />
}
