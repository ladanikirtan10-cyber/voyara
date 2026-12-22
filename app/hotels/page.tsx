import { Suspense } from 'react'
import Hotels from '@/components/Hotels'
import { city } from '@/lib/geo'
export const metadata = { title: 'Hotels' }
export default async function Page({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const c = city(+((await searchParams).city ?? 0))
  return <Suspense><Hotels initialCity={c && { id: c.id, name: c.name }} /></Suspense>
}
