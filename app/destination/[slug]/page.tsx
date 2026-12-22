import { notFound, redirect } from 'next/navigation'
import Explorer from '@/components/Explorer'
import { destination, isCity } from '@/lib/environments'
import { country, findCity, haversineKm } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
import { photorealKey } from '@/lib/photoreal'
type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ arrive?: string }> }
export const generateMetadata = async ({ params }: P) => ({ title: destination((await params).slug)?.name })
export default async function Page({ params, searchParams }: P) {
  const d = destination((await params).slug)
  if (!d) notFound()
  const base = findCity(d.base, d.country)
  if (isCity(d) && base) redirect(`/city/${base.id}`)
  return <Explorer kind="destination" id={d.slug} name={d.name} cityId={base?.id} cityName={d.base} country={{ code: d.country, name: country(d.country)!.name }} at={{ lat: d.lat, lng: d.lng }} zoom={d.zoom} pitch={d.pitch} bearing={d.bearing} range={12000} tags={d.tags} view={d.view}
    arrive={!!(await searchParams).arrive} landmarks={LANDMARKS.filter((l) => l.country === d.country && haversineKm(l, d) < d.reach).sort((a, b) => haversineKm(a, d) - haversineKm(b, d))} photoreal={photorealKey()} />
}
