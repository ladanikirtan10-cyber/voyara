'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, CURRENCIES, day, money, useApi } from '@/lib/client'
import type { Trip } from '@/lib/trips'
import { Empty, Loading, Notice, TripPicker, type TripRow } from './ui'

const STATUS: Record<string, [string, string]> = { confirmed: ['Confirmed price', 'text-ink'], live_quote: ['Live quote', 'text-ink'], test_quote: ['Test data', 'text-amber'], estimate: ['Estimate', 'text-amber'], user_entered: ['You entered', 'text-ink'], unknown: ['Not known yet', 'text-mist'] }
const EDITABLE = (c: string) => !['hotels', 'international_flights', 'domestic_flights'].includes(c)

export default function Budget() {
  const sp = useSearchParams()
  const trips = useApi<{ trips: TripRow[] }>('/api/trips')
  const [pick, setPick] = useState(sp.get('trip') ?? '')
  const id = pick || trips.data?.trips[0]?.id || ''
  const load = useApi<Trip>(id ? `/api/trips/${id}` : null)
  const [t, setT] = useState<Trip | null>(null)
  const [edit, setEdit] = useState<{ cat: string; v: string } | null>(null)
  const [cap, setCap] = useState('')
  const [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  useEffect(() => { if (load.data) { setT(load.data); setCap(String(load.data.config.budget ?? '')) } }, [load.data])
  const run = async (a: object) => { set({ busy: true }); try { const x = await api<Trip>(`/api/trips/${id}`, a); setT(x); setCap(String(x.config.budget ?? '')); set({}) } catch (e) { set({ error: e as Error }) } }
  if (trips.data && !trips.data.trips.length) return <div className="page"><h1>Budget</h1><Empty title="Nothing to add up yet" href="/plan" cta="Plan a trip">Once a trip exists, its costs appear here with the source of every figure.</Empty></div>
  if (load.error) return <div className="page"><Notice error={load.error} retry={load.reload} /></div>
  if (!t) return <div className="page"><h1>Budget</h1><div className="mt-6"><Loading /></div></div>
  const b = t.budget, max = Math.max(1, ...b.lines.map((l) => l.amount ?? 0)), m = (n: number) => money(n, b.currency), over = b.remaining != null && b.remaining < 0
  return (
    <div className="page">
      <div className="flex flex-wrap items-end justify-between gap-6"><h1>Budget</h1><div className="w-72"><TripPicker trips={trips.data?.trips ?? []} value={id} onChange={(x) => { setT(null); setPick(x) }} /></div></div>
      <div className="mt-10 grid gap-10 rounded-[24px] bg-ivory p-7 md:grid-cols-[1fr_22rem] md:p-10">
        <div><p className="num font-place text-[clamp(3.4rem,8vw,6rem)] leading-none">{m(b.total)}</p>
          <p className="mt-3 max-w-[60ch] text-lg text-ink/85">{m(b.perPerson)} per person, {m(b.perDay)} a day for {b.days} days.{b.missing.length > 0 && <> This leaves out {b.missing.length} costs not known yet: {b.missing.map((x) => x[0].toLowerCase() + x.slice(1)).join(', ')}.</>}</p>
          {b.taxesAndFees > 0 && <p className="mt-1 text-mist">Taxes and fees stated by providers: {m(b.taxesAndFees)}.</p>}</div>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (+cap > 0) run({ type: 'update', patch: { budget: +cap } }) }}>
          <div className="grid grid-cols-[1fr_6rem] gap-2"><label className="field">Most you want to spend<input className="input num" type="number" min={1} value={cap} onChange={(e) => setCap(e.target.value)} /></label><label className="field">Currency<select className="input" disabled={s.busy} value={b.currency} onChange={(e) => run({ type: 'update', patch: { currency: e.target.value } })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
          <button className="btn btn-quiet w-full" disabled={s.busy || !(+cap > 0)}>Update budget</button>
          {b.remaining != null && <p role="status" className={over ? 'text-coral' : ''}>{over ? `${m(-b.remaining)} over budget so far.` : `${m(b.remaining)} left so far.`}</p>}
        </form>
      </div>
      <div className="mt-6 space-y-3">{s.error && <Notice error={s.error} />}{b.fxNote && <Notice><p>{b.fxNote}</p></Notice>}</div>
      <section className="mt-10"><h2>Where it goes</h2>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[42rem] text-left"><thead className="text-sm text-mist"><tr><th className="py-2 font-normal">Cost</th><th className="w-1/4 font-normal"><span className="sr-only">Share</span></th><th className="pr-6 text-right font-normal">Amount</th><th className="font-normal">Basis</th><th /></tr></thead>
          <tbody>{b.lines.map((l, i) => <tr key={i} className="border-t border-line align-top"><td className="py-3 pr-4">{l.label}</td><td className="py-3 pr-4 align-middle">{l.amount ? <span title={`${l.label}: ${m(l.amount)}`} className="block h-3 rounded-r-[4px] bg-ocean" style={{ width: `${Math.max(1, (l.amount / max) * 100)}%` }} /> : null}</td>
            <td className="num py-3 pr-6 text-right">{edit?.cat === l.category ? <form className="flex justify-end gap-2" onSubmit={(e) => { e.preventDefault(); run({ type: 'setAllowance', category: l.category, amount: edit.v === '' ? null : +edit.v }); setEdit(null) }}><input autoFocus aria-label={`${l.label} allowance`} type="number" min={0} className="input min-h-9! w-28" value={edit.v} onChange={(e) => setEdit({ ...edit, v: e.target.value })} /><button className="btn btn-small">Save</button></form> : l.amount == null ? 'Unknown' : m(l.amount)}</td>
            <td className="max-w-72 py-3 text-sm"><span className={STATUS[l.status][1]}>{STATUS[l.status][0]}</span><span className="block text-mist">{l.basis}</span></td>
            <td className="py-3 text-right text-sm">{EDITABLE(l.category) ? edit?.cat === l.category ? <button className="link" onClick={() => setEdit(null)}>Cancel</button> : <span className="flex justify-end gap-3">{l.status === 'user_entered' && <button className="link" onClick={() => run({ type: 'setAllowance', category: l.category, amount: null })}>Reset</button>}<button className="link" onClick={() => setEdit({ cat: l.category, v: l.amount == null ? '' : String(Math.round(l.amount)) })}>{l.amount == null ? 'Set' : 'Edit'}</button></span> : <Link className="link" href={l.category === 'hotels' ? `/hotels?trip=${id}` : `/flights?trip=${id}`}>{l.amount == null ? 'Find' : 'Change'}</Link>}</td></tr>)}</tbody></table></div>
        <p className="mt-4 text-sm text-mist">{(['live_quote', 'test_quote', 'estimate', 'user_entered'] as const).filter((k) => b.byStatus[k] > 0).map((k) => `${STATUS[k][0]}: ${m(b.byStatus[k])}`).join('. ')}. {t.fx && `Converted at ${t.fx.source}, ${day(t.fx.date, { day: 'numeric', month: 'short', year: 'numeric' })}.`}</p>
      </section>
      {t.savings.length > 0 && <section className="mt-12"><h2>{over ? 'Ways back under budget' : 'Ways to spend less'}</h2><ul className="mt-3 max-w-3xl">{t.savings.map((x) => <li key={x.id} className="flex items-center justify-between gap-6 border-b border-line py-3"><span>{x.label}<span className="block text-sm text-mist">{x.how}</span></span><span className="flex shrink-0 items-center gap-4"><b className="num">{m(x.saves)}</b><button className="btn btn-quiet btn-small" disabled={s.busy} onClick={() => run(x.action!.type === 'hotel' ? { type: 'selectHotel', stop: +(x.action as any).key, offerId: (x.action as any).offerId } : x.action!.type === 'transport' ? { type: 'update', patch: { transport: 'public' } } : x.action!.type === 'flight' ? { type: 'selectFlight', key: (x.action as any).key, offerId: (x.action as any).offerId } : { type: 'setAllowance', category: (x.action as any).category, amount: (x.action as any).amount })}>Apply</button></span></li>)}</ul></section>}
      <Link className="btn btn-quiet mt-10" href={`/trips/${id}`}>Open itinerary</Link>
    </div>
  )
}
