import { Suspense } from 'react'
import Hotels from '@/components/Hotels'
import { place } from '@/lib/places'
export const metadata = { title: 'Hotels' }
export default async function Page({ searchParams }: { searchParams: Promise<{ city?: string }> }) {
  const c = await place(+((await searchParams).city ?? 0)).catch(() => undefined)
  return <Suspense><Hotels initialCity={c && { id: c.id, name: c.name }} /></Suspense>
}
