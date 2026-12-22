'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Icon } from '@/components/Icon'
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
      <div className="mt-10">{loading && !data ? <Loading /> : error ? <Notice error={error} retry={reload} /> : !data?.trips.length ? <Empty title="No trips yet" href="/plan" cta="Plan a trip">Pick a few cities and Voyara arranges the days around opening hours and travel time.</Empty> : (
        <ul className="grid gap-x-8 gap-y-12 md:grid-cols-2">{data.trips.map((t) => <li key={t.id}>
          <Link href={`/trips/${t.id}`} className="group block">
            {t.shot ? <img src={t.shot.src} alt={t.shot.shows} className="aspect-16/9 w-full rounded-[20px] object-cover" /> : <span className="grid aspect-16/9 w-full place-items-center rounded-[20px] bg-tint text-ocean"><Icon name="route" className="size-9" /></span>}
            <span className="mt-4 flex items-start justify-between gap-4"><span className="font-place text-[2rem] leading-tight transition-colors group-hover:text-sea">{t.title}</span><span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-sea transition-colors group-hover:bg-ocean group-hover:text-white"><Icon name="arrow" className="size-4" /></span></span>
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-mist"><span>{day(t.startDate, { day: 'numeric', month: 'long', year: 'numeric' })}, {t.days} days</span>{t.total && <span className="num text-ink">{money(+t.total, t.currency)}</span>}
          {confirm === t.id ? <span className="flex gap-3"><button className="link text-coral!" onClick={() => api(`/api/trips/${t.id}`, {}, 'DELETE').then(reload)}>Delete for good</button><button className="link" onClick={() => setConfirm('')}>Keep</button></span> : <button className="link text-sm" onClick={() => setConfirm(t.id)}>Delete</button>}</p>
          {t.shot && <p className="credit mt-1">{t.shot.shows}. <a className="underline underline-offset-2" href={t.shot.page} target="_blank" rel="noreferrer">{t.shot.artist}, {t.shot.license}</a></p>}</li>)}</ul>)}</div>
      {!!saved.data?.saved.length && <section className="mt-14"><h2>Saved places</h2><ul className="mt-4 flex flex-wrap gap-2">{saved.data.saved.map((s) => <li key={s.id}><Link className="choice inline-flex items-center" href={s.href}>{s.name}</Link></li>)}</ul></section>}
    </div>
  )
}
