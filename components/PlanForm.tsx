'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, CURRENCIES, inDays } from '@/lib/client'
import type { Trip } from '@/lib/trips'
import { Icon } from './Icon'
import { AirportSearch, Choices, CitySearch, Loading, Notice, Num } from './ui'

export const INTERESTS = [['history', 'History'], ['museum', 'Museums'], ['scenic', 'Scenery'], ['architecture', 'Architecture'], ['religious', 'Temples and churches'], ['shopping', 'Shopping'], ['family', 'Family days'], ['sightseeing', 'Local sights']] as const
export const STYLES = [['budget', 'Budget'], ['premium', 'Premium'], ['luxury', 'Luxury']] as const
export const PACES = [['relaxed', 'Relaxed'], ['balanced', 'Balanced'], ['packed', 'Packed']] as const
export const FOODS = [['any', 'Anything'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['halal', 'Halal']] as const
export const WAYS = [['public', 'Public transport'], ['taxi', 'Taxis'], ['car', 'Rental car']] as const
type Stop = { cityId: number; name: string; nights: number }

function Describe() {
  const router = useRouter()
  const [text, setText] = useState('')
  const [log, setLog] = useState<{ role: string; content: string }[]>([])
  const [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  const send = async (e: React.FormEvent) => {
    e.preventDefault(); set({ busy: true }); setLog((l) => [...l, { role: 'user', content: text }])
    try { const r = await api('/api/assistant', { message: text }); setLog((l) => [...l, { role: 'assistant', content: r.reply }]); setText(''); set({}); if (r.tripId) router.push(`/trips/${r.tripId}`) } catch (err) { set({ error: err as Error }) }
  }
  return (
    <form onSubmit={send} className="space-y-4 rounded-[24px] bg-ivory p-6 md:p-9">
      {log.map((m, i) => <p key={i} className={m.role === 'user' ? 'text-mist' : 'whitespace-pre-line'}>{m.content}</p>)}
      <label className="field">Describe the trip you want<textarea className="input min-h-32 rounded-[18px]! p-5! text-lg!" required maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Four days in Hallstatt, Austria from 12 March, two adults, ₹3 lakh in total. Any place on Earth works, and so do several: Da Nang, Hoi An and Hanoi." /></label>
      <button className="btn" disabled={s.busy}>{!s.busy && <Icon name="spark" className="size-4.5" />}{s.busy ? 'Working on it' : 'Plan it'}</button>
      {s.error && <Notice error={s.error} />}
    </form>
  )
}

/** With `trip`, the same form edits that trip: only what changed is sent, and the plan is rebuilt around it. */
export default function PlanForm({ first, include, from, trip, onSaved }: { first?: Stop; include?: { id: string; name: string }; from?: string; trip?: Trip; onSaved?: (t: Trip) => void }) {
  const router = useRouter(), c = trip?.config
  const [stops, setStops] = useState<Stop[]>(trip ? trip.stops.map(({ cityId, name, nights }) => ({ cityId, name, nights })) : first ? [first] : [])
  const [f, setF] = useState(c ? { startDate: c.startDate, adults: c.adults, childrenAges: c.childrenAges, rooms: c.rooms, currency: c.currency, budget: String(c.budget ?? ''), style: c.style as string, pace: c.pace as string, food: c.food ?? 'any', interests: c.interests, transport: c.transport ?? 'public', originAirport: c.originAirport ?? '', originCity: c.originCity ?? '' } : { startDate: inDays(45), adults: 2, childrenAges: [] as number[], rooms: 1, currency: 'USD', budget: '', style: 'premium', pace: 'balanced', food: 'any', interests: ['history', 'scenic'] as string[], transport: 'public', originAirport: '', originCity: '' })
  const [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  useEffect(() => { if (!trip) api('/api/preferences').then((p) => up(Object.fromEntries(['currency', 'style', 'pace', 'food', 'interests'].filter((k) => p[k]).map((k) => [k, p[k]])))).catch(() => {}) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stops.length) return set({ error: new Error('Add at least one destination.') })
    set({ busy: true })
    try {
      if (trip && c) {
        const next: Record<string, unknown> = { ...f, budget: f.budget ? +f.budget : null, stops: stops.map(({ cityId, nights }) => ({ cityId, nights })) }, was: Record<string, unknown> = { ...c, budget: c.budget ?? null, food: c.food ?? 'any', transport: c.transport ?? 'public', originAirport: c.originAirport ?? '', originCity: c.originCity ?? '' }
        const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k]) && v !== ''))
        return onSaved?.(Object.keys(patch).length ? await api<Trip>(`/api/trips/${trip.id}`, { type: 'update', patch }) : trip)
      }
      const r = await api('/api/trips', { config: { ...f, budget: f.budget ? +f.budget : undefined, originAirport: f.originAirport || undefined, originCity: f.originCity || undefined, stops: stops.map(({ cityId, nights }) => ({ cityId, nights })), include: include ? [include.id] : [] } })
      router.push(`/trips/${r.id}${r.warnings.length ? '?limited=1' : ''}`)
    } catch (err) { set({ error: err as Error }) }
  }
  const [finding, setFinding] = useState<{ busy?: string; note?: string; error?: Error }>({})
  // A country, region or landmark is not somewhere to sleep, so it becomes towns inside it, which the traveller can change.
  const add = async (h: { type: string; id: string; name: string; wide?: boolean }) => {
    if ((h.type === 'city' || h.type === 'place') && !h.wide) { setFinding({}); return setStops((l) => [...l, { cityId: +h.id, name: h.name, nights: 3 }].slice(0, 8)) }
    setFinding({ busy: h.name })
    try {
      const r: { stops: Stop[] } = await api(`/api/bases?type=${h.type}&id=${encodeURIComponent(h.id)}&nights=${h.type === 'landmark' ? 3 : 7}`)
      setStops((l) => [...l, ...r.stops.map(({ cityId, name, nights }) => ({ cityId, name, nights }))].slice(0, 8))
      setFinding({ note: `${h.name} is planned from ${r.stops.map((x) => x.name).join(', ')}. Change the nights, remove a stop or add another.` })
    } catch (error) { setFinding({ error: error as Error }) }
  }
  useEffect(() => { const [type, id, name] = (from ?? '').split('~'); if (type && id && name && !first) add({ type, id, name, wide: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const setStop = (i: number, p: Partial<Stop>) => setStops(stops.map((x, k) => (k === i ? { ...x, ...p } : x)))
  return (
    <div className="mt-10 space-y-14">
      {!trip && <Describe />}
      <form onSubmit={submit} className="space-y-12">
        <section className="grid gap-x-12 md:grid-cols-[17rem_minmax(0,1fr)]">
          <h2 className="mb-5">{trip ? 'Where and when' : 'Set it yourself'}</h2><div>
          {include && <p className="mt-2 text-mist">{include.name} will be on the itinerary.</p>}
          <ol className="space-y-2">{stops.map((x, i) => (
            <li key={i} className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3"><span className="font-place text-2xl">{x.name}</span>
              <div className="flex items-end gap-3"><Num label="Nights" value={x.nights} min={1} max={30} onChange={(nights) => setStop(i, { nights })} />{i > 0 && <button type="button" className="btn btn-quiet" onClick={() => { const c = [...stops]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; setStops(c) }}>Earlier</button>}<button type="button" className="btn btn-quiet" onClick={() => setStops(stops.filter((_, k) => k !== i))}>Remove</button></div></li>))}</ol>
          {stops.length < 8 && <div className="mt-4 max-w-sm"><p className="mb-1.5 text-sm text-mist">{stops.length ? 'Add another destination' : 'Destination'}</p><CitySearch clear onPick={add} /></div>}
          <div className="mt-3 max-w-[62ch]">{finding.busy && <Loading>Finding towns to stay in for {finding.busy}</Loading>}{finding.note && <p role="status" className="text-mist">{finding.note}</p>}{finding.error && <Notice error={finding.error} />}</div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2"><label className="field">Arrival date<input className="input" type="date" required min={trip && f.startDate < inDays(0) ? undefined : inDays(0)} value={f.startDate} onChange={(e) => up({ startDate: e.target.value })} /></label><div className="field"><span>Leaving from</span><AirportSearch label="Leaving from" value={f.originAirport || f.originCity || undefined} onPick={(originAirport, originCity) => up({ originAirport, originCity })} /></div></div></div>
        </section>
        <section className="grid gap-x-12 border-t border-line pt-10 md:grid-cols-[17rem_minmax(0,1fr)]"><h2 className="mb-5">Who is going</h2>
          <div className="flex flex-wrap gap-8"><Num label="Adults" value={f.adults} min={1} max={9} onChange={(adults) => up({ adults, rooms: Math.min(f.rooms, adults) })} /><Num label="Children" value={f.childrenAges.length} min={0} max={6} onChange={(n) => up({ childrenAges: Array.from({ length: n }, (_, i) => f.childrenAges[i] ?? 8) })} /><Num label="Rooms" value={f.rooms} min={1} max={Math.min(5, f.adults)} onChange={(rooms) => up({ rooms })} />
            {f.childrenAges.map((a, i) => <label key={i} className="field">Child {i + 1} age<select className="input" value={a} onChange={(e) => up({ childrenAges: f.childrenAges.map((x, k) => (k === i ? +e.target.value : x)) })}>{Array.from({ length: 18 }, (_, n) => <option key={n}>{n}</option>)}</select></label>)}</div>
        </section>
        <section className="grid gap-x-12 border-t border-line pt-10 md:grid-cols-[17rem_minmax(0,1fr)]"><h2 className="mb-5">How you like to travel</h2><div className="space-y-6">
          <div className="grid max-w-md grid-cols-[1fr_7rem] gap-3"><label className="field">Total budget (optional)<input className="input num" type="number" min={1} inputMode="numeric" value={f.budget} onChange={(e) => up({ budget: e.target.value })} /></label><label className="field">Currency<select className="input" value={f.currency} onChange={(e) => up({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
          <Choices label="Stay and dining level" options={STYLES} value={f.style as any} onChange={(style) => up({ style })} />
          <Choices label="Pace" options={PACES} value={f.pace as any} onChange={(pace) => up({ pace })} />
          <Choices label="Interests" options={INTERESTS} value={f.interests as any} onChange={(v) => up({ interests: f.interests.includes(v) ? f.interests.filter((x) => x !== v) : [...f.interests, v] })} />
          <Choices label="Food" options={FOODS} value={f.food as any} onChange={(food) => up({ food })} />
          <Choices label="Getting around" options={WAYS} value={f.transport as any} onChange={(transport) => up({ transport })} /></div>
        </section>
        {s.error && <Notice error={s.error} />}
        <div className="flex flex-wrap items-center gap-4 border-t border-line pt-8"><button className="btn" disabled={s.busy}>{trip ? 'Save and replan' : 'Build itinerary'}<Icon name="arrow" className="size-4" /></button>{s.busy && <Loading>Gathering places and routes. This can take up to a minute.</Loading>}</div>
      </form>
    </div>
  )
}
