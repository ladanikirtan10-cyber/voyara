'use client'
import { useState } from 'react'
import { duration } from '@/lib/client'
import { Icon } from './Icon'

type Port = { iata: string; name: string; city: string }
export type FareLinks = { from: Port; to: Port; km: number; minutes: number; links: { name: string; url: string }[] }

export default function Fares({ r, currency, onSave }: { r: FareLinks; currency?: string; onSave?: (total: number) => Promise<void> }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <section className="card mt-6 p-6 md:p-9" aria-label={`${r.from.city} to ${r.to.city}`}>
      <div className="flex items-center gap-4 md:gap-8">
        <p><span className="block font-place text-[clamp(3rem,8vw,5.5rem)] leading-none">{r.from.iata}</span><span className="text-sm text-mist">{r.from.city}, {r.from.name}</span></p>
        <span aria-hidden className="relative mb-6 h-px flex-1 border-t-2 border-dashed border-ocean/40"><span className="absolute left-1/2 top-0 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-tint text-ocean"><Icon name="plane" /></span></span>
        <p className="text-right"><span className="block font-place text-[clamp(3rem,8vw,5.5rem)] leading-none">{r.to.iata}</span><span className="text-sm text-mist">{r.to.city}, {r.to.name}</span></p>
      </div>
      <p className="num mt-4">{r.km.toLocaleString('en')} km in a straight line, about {duration(Math.round(r.minutes / 5) * 5)} in the air if flown nonstop. <span className="text-amber">Estimate, not a timetable.</span></p>
      <p className="mt-4 max-w-[62ch]">Voyara has no fare feed, so it shows no made-up fares. These open with your route, dates and party filled in:</p>
      <div className="mt-4 flex flex-wrap gap-3">{r.links.map((l, i) => <a key={l.name} className={i ? 'btn btn-quiet' : 'btn'} href={l.url} target="_blank" rel="noreferrer">See live fares on {l.name}</a>)}</div>
      {onSave && <form className="mt-8 flex flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSave(+v); setBusy(false) }}><label className="field w-64">Fare you found, everyone together ({currency})<input className="input num" type="number" min={1} step="any" required value={v} onChange={(e) => setV(e.target.value)} /></label><button className="btn" disabled={busy}>Add to budget</button></form>}
    </section>
  )
}
