'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import Chat from '@/components/Chat'
import { TripPicker, type TripRow } from '@/components/ui'
import { useApi } from '@/lib/client'
export default function Page() {
  const { data } = useApi<{ trips: TripRow[] }>('/api/trips')
  const [id, setId] = useState('')
  const router = useRouter()
  return (
    <div className="page grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <div><h1>Talk your trip into shape</h1><p className="mt-5 max-w-[26rem] text-lg text-mist">The companion works on your trip directly: searching, swapping, rescheduling and recalculating the budget.</p>{!!data?.trips.length && <div className="mt-8 max-w-sm"><TripPicker trips={data.trips} value={id} onChange={setId} /></div>}</div>
      <div className="card h-[min(44rem,calc(100dvh-11rem))] min-h-[26rem] p-5 md:p-7"><Chat key={id} tripId={id || undefined} onChange={(t) => !id && t && router.push(`/trips/${t}`)} /></div>
    </div>
  )
}
