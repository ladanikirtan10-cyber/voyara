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
  return <div className="page flex min-h-dvh max-w-3xl! flex-col pb-8!"><h1>Companion</h1><p className="mb-4 mt-3 text-mist">It works on your trip directly: searching, swapping, rescheduling and recalculating the budget.</p>{!!data?.trips.length && <div className="mb-4 max-w-sm"><TripPicker trips={data.trips} value={id} onChange={setId} /></div>}<div className="min-h-80 flex-1"><Chat key={id} tripId={id || undefined} onChange={(t) => !id && t && router.push(`/trips/${t}`)} /></div></div>
}
