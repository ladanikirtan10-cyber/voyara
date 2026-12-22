'use client'
import { useState } from 'react'
import { duration } from '@/lib/client'

type Port = { iata: string; name: string; city: string }
export type FareLinks = { from: Port; to: Port; km: number; minutes: number; links: { name: string; url: string }[] }

export default function Fares({ r, currency, onSave }: { r: FareLinks; currency?: string; onSave?: (total: number) => Promise<void> }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <section className="mt-6 max-w-3xl border-t border-line pt-6">
      <h2>{r.from.city} to {r.to.city}</h2>
      <p className="mt-1 text-mist">{r.from.name} ({r.from.iata}) to {r.to.name} ({r.to.iata})</p>
      <p className="num mt-4">{r.km.toLocaleString('en')} km in a straight line, about {duration(Math.round(r.minutes / 5) * 5)} in the air if flown nonstop. <span className="text-amber">Estimate, not a timetable.</span></p>
      <p className="mt-4 max-w-[62ch]">Voyara has no fare feed, so it shows no made-up fares. These open with your route, dates and party filled in:</p>
      <div className="mt-4 flex flex-wrap gap-3">{r.links.map((l, i) => <a key={l.name} className={i ? 'btn btn-quiet' : 'btn'} href={l.url} target="_blank" rel="noreferrer">See live fares on {l.name}</a>)}</div>
      {onSave && <form className="mt-8 flex flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSave(+v); setBusy(false) }}><label className="field w-64">Fare you found, everyone together ({currency})<input className="input num" type="number" min={1} step="any" required value={v} onChange={(e) => setV(e.target.value)} /></label><button className="btn" disabled={busy}>Add to budget</button></form>}
    </section>
  )
}
