import { Suspense } from 'react'
import PlanForm from '@/components/PlanForm'
import { city } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
export const metadata = { title: 'Plan a trip' }
export const dynamic = 'force-dynamic'
export default async function Page({ searchParams }: { searchParams: Promise<{ city?: string; include?: string }> }) {
  const q = await searchParams, c = q.city ? city(+q.city) : undefined, l = LANDMARKS.find((x) => x.id === q.include)
  return <div className="page"><h1>Plan a trip</h1><Suspense><PlanForm first={c && { cityId: c.id, name: c.name, nights: 3 }} include={l && { id: l.id, name: l.name }} /></Suspense></div>
}
