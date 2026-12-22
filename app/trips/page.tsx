'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Empty, Loading, Notice, type TripRow } from '@/components/ui'
import { api, day, money, useApi } from '@/lib/client'
export default function Page() {
  const { data, error, loading, reload } = useApi<{ trips: TripRow[] }>('/api/trips')
  const auth = useApi('/api/auth')
  const [confirm, setConfirm] = useState('')
  const saved = useApi<{ saved: { id: string; name: string; href: string }[] }>('/api/saved')
  return (
    <div className="page"><h1>My trips</h1>
      {auth.data && !auth.data.user && !!data?.trips.length && <div className="mt-6"><Notice><p>These trips live in this browser session. <Link className="link" href="/login?new=1">Create an account</Link> to keep them.</p></Notice></div>}
      <div className="mt-8">{loading && !data ? <Loading /> : error ? <Notice error={error} retry={reload} /> : !data?.trips.length ? <Empty title="No trips yet" href="/plan" cta="Plan a trip">Pick a few cities and Voyara arranges the days around opening hours and travel time.</Empty> : (
        <ul className="border-t border-line">{data.trips.map((t) => <li key={t.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line py-5"><Link href={`/trips/${t.id}`} className="min-w-60 flex-1 font-place text-2xl hover:text-sea">{t.title}</Link><span className="text-mist">{day(t.startDate, { day: 'numeric', month: 'long', year: 'numeric' })}, {t.days} days</span>{t.total && <span className="num">{money(+t.total, t.currency)}</span>}
          {confirm === t.id ? <span className="flex gap-3"><button className="link text-coral!" onClick={() => api(`/api/trips/${t.id}`, {}, 'DELETE').then(reload)}>Delete for good</button><button className="link" onClick={() => setConfirm('')}>Keep</button></span> : <button className="link text-sm" onClick={() => setConfirm(t.id)}>Delete</button>}</li>)}</ul>)}</div>
      {!!saved.data?.saved.length && <section className="mt-14"><h2>Saved places</h2><ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">{saved.data.saved.map((s) => <li key={s.id}><Link className="link" href={s.href}>{s.name}</Link></li>)}</ul></section>}
    </div>
  )
}
