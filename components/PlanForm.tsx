'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, CURRENCIES, inDays } from '@/lib/client'
import { AirportSearch, Choices, CitySearch, Loading, Notice, Num } from './ui'

export const INTERESTS = [['history', 'History'], ['museum', 'Museums'], ['scenic', 'Scenery'], ['architecture', 'Architecture'], ['religious', 'Temples and churches'], ['shopping', 'Shopping'], ['family', 'Family days'], ['sightseeing', 'Local sights']] as const
export const STYLES = [['budget', 'Budget'], ['premium', 'Premium'], ['luxury', 'Luxury']] as const
export const PACES = [['relaxed', 'Relaxed'], ['balanced', 'Balanced'], ['packed', 'Packed']] as const
export const FOODS = [['any', 'Anything'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['halal', 'Halal']] as const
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
    <form onSubmit={send} className="max-w-3xl space-y-3">
      {log.map((m, i) => <p key={i} className={m.role === 'user' ? 'text-mist' : 'whitespace-pre-line'}>{m.content}</p>)}
      <label className="field">Describe the trip you want<textarea className="input min-h-32" required maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Four days in Hallstatt, Austria from 12 March, two adults, ₹3 lakh in total. Any place on Earth works, and so do several: Da Nang, Hoi An and Hanoi." /></label>
      <button className="btn" disabled={s.busy}>{s.busy ? 'Working on it' : 'Plan it'}</button>
      {s.error && <Notice error={s.error} />}
    </form>
  )
}

export default function PlanForm({ first, include, from }: { first?: Stop; include?: { id: string; name: string }; from?: string }) {
  const router = useRouter()
  const [stops, setStops] = useState<Stop[]>(first ? [first] : [])
  const [f, setF] = useState({ startDate: inDays(45), adults: 2, childrenAges: [] as number[], rooms: 1, currency: 'USD', budget: '', style: 'premium', pace: 'balanced', food: 'any', interests: ['history', 'scenic'] as string[], transport: 'public', originAirport: '', originCity: '' })
  const [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  useEffect(() => { api('/api/preferences').then((p) => up(Object.fromEntries(['currency', 'style', 'pace', 'food', 'interests'].filter((k) => p[k]).map((k) => [k, p[k]])))).catch(() => {}) }, [])
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stops.length) return set({ error: new Error('Add at least one destination.') })
    set({ busy: true })
    try {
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
    <div className="mt-8 space-y-12">
      <Describe />
      <form onSubmit={submit} className="space-y-10 border-t border-line pt-10">
        <section className="max-w-3xl">
          <h2>Where, and for how long</h2>
          {include && <p className="mt-2 text-mist">{include.name} will be on the itinerary.</p>}
          <ol className="mt-5 space-y-2">{stops.map((x, i) => (
            <li key={i} className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3"><span className="font-place text-2xl">{x.name}</span>
              <div className="flex items-end gap-3"><Num label="Nights" value={x.nights} min={1} max={30} onChange={(nights) => setStop(i, { nights })} />{i > 0 && <button type="button" className="btn btn-quiet" onClick={() => { const c = [...stops]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; setStops(c) }}>Earlier</button>}<button type="button" className="btn btn-quiet" onClick={() => setStops(stops.filter((_, k) => k !== i))}>Remove</button></div></li>))}</ol>
          {stops.length < 8 && <div className="mt-4 max-w-sm"><p className="mb-1.5 text-sm text-mist">{stops.length ? 'Add another destination' : 'Destination'}</p><CitySearch clear onPick={add} /></div>}
          <div className="mt-3 max-w-[62ch]">{finding.busy && <Loading>Finding towns to stay in for {finding.busy}</Loading>}{finding.note && <p role="status" className="text-mist">{finding.note}</p>}{finding.error && <Notice error={finding.error} />}</div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2"><label className="field">Arrival date<input className="input" type="date" required min={inDays(0)} value={f.startDate} onChange={(e) => up({ startDate: e.target.value })} /></label><div className="field"><span>Leaving from</span><AirportSearch label="Leaving from" onPick={(originAirport, originCity) => up({ originAirport, originCity })} /></div></div>
        </section>
        <section><h2>Who is going</h2>
          <div className="mt-5 flex flex-wrap gap-8"><Num label="Adults" value={f.adults} min={1} max={9} onChange={(adults) => up({ adults, rooms: Math.min(f.rooms, adults) })} /><Num label="Children" value={f.childrenAges.length} min={0} max={6} onChange={(n) => up({ childrenAges: Array.from({ length: n }, (_, i) => f.childrenAges[i] ?? 8) })} /><Num label="Rooms" value={f.rooms} min={1} max={Math.min(5, f.adults)} onChange={(rooms) => up({ rooms })} />
            {f.childrenAges.map((a, i) => <label key={i} className="field">Child {i + 1} age<select className="input" value={a} onChange={(e) => up({ childrenAges: f.childrenAges.map((x, k) => (k === i ? +e.target.value : x)) })}>{Array.from({ length: 18 }, (_, n) => <option key={n}>{n}</option>)}</select></label>)}</div>
        </section>
        <section className="space-y-6"><h2>How you like to travel</h2>
          <div className="grid max-w-md grid-cols-[1fr_7rem] gap-3"><label className="field">Total budget (optional)<input className="input num" type="number" min={1} inputMode="numeric" value={f.budget} onChange={(e) => up({ budget: e.target.value })} /></label><label className="field">Currency<select className="input" value={f.currency} onChange={(e) => up({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
          <Choices label="Stay and dining level" options={STYLES} value={f.style as any} onChange={(style) => up({ style })} />
          <Choices label="Pace" options={PACES} value={f.pace as any} onChange={(pace) => up({ pace })} />
          <Choices label="Interests" options={INTERESTS} value={f.interests as any} onChange={(v) => up({ interests: f.interests.includes(v) ? f.interests.filter((x) => x !== v) : [...f.interests, v] })} />
          <Choices label="Food" options={FOODS} value={f.food as any} onChange={(food) => up({ food })} />
        </section>
        {s.error && <Notice error={s.error} />}
        <div className="flex items-center gap-4"><button className="btn" disabled={s.busy}>Build itinerary</button>{s.busy && <Loading>Gathering places and routes. This can take up to a minute.</Loading>}</div>
      </form>
    </div>
  )
}
