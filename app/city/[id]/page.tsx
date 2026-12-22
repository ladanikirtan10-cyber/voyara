import { notFound } from 'next/navigation'
import Explorer from '@/components/Explorer'
import { city, country, haversineKm } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
type P = { params: Promise<{ id: string }>; searchParams: Promise<{ arrive?: string }> }
export const generateMetadata = async ({ params }: P) => ({ title: city(+(await params).id)?.name })
export default async function Page({ params, searchParams }: P) {
  const c = city(+(await params).id)
  if (!c) notFound()
  return <Explorer kind="city" id={String(c.id)} name={c.name} cityId={c.id} cityName={c.name} country={{ code: c.country, name: country(c.country)?.name ?? c.country }} at={{ lat: c.lat, lng: c.lng }} zoom={13.2} pitch={58} range={4000}
    arrive={!!(await searchParams).arrive} landmarks={LANDMARKS.filter((l) => l.country === c.country && haversineKm(l, c) < 160)} tilesKey={process.env.GOOGLE_MAP_TILES_BROWSER_KEY || undefined} />
}
