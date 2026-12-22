'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api, day, inDays, money, useApi } from '@/lib/client'
import type { Trip } from '@/lib/trips'
import type { FlightOffer } from '@/lib/types'
import Fares, { type FareLinks } from './Fares'
import Journeys from './Journeys'
import { shot } from '@/lib/photos'
import { PriceTag } from './Hotels'
import PageHead from './PageHead'
import { AirportSearch, Loading, Notice, Num, TripPicker, type TripRow } from './ui'

const iso = (s: string) => { const m = s.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/); return m ? `${(+m[1] || 0) * 24 + (+m[2] || 0)} h ${m[3] ?? 0} min` : s }
const time = (s: string) => s.slice(11, 16)
export default function Flights() {
  const sp = useSearchParams()
  const trips = useApi<{ trips: TripRow[] }>('/api/trips')
  const [tripId, setTripId] = useState(sp.get('trip') ?? '')
  const load = useApi<Trip>(tripId ? `/api/trips/${tripId}` : null)
  const [t, setT] = useState<Trip>()
  useEffect(() => setT(tripId && load.data?.id === tripId ? load.data : undefined), [load.data, tripId])
  const live = !!t?.live.flights
  const [f, setF] = useState({ from: '', to: '', depart: inDays(45), return: inDays(52), round: true, adults: 1, childrenAges: [] as number[], cabin: 'economy', key: '' })
  const [res, setRes] = useState<{ offers?: FlightOffer[]; error?: Error; loading?: boolean } & Partial<FareLinks>>({})
  const [nonstop, setNonstop] = useState(false)
  const [sort, setSort] = useState('price')
  const [added, setAdded] = useState<{ msg?: string; error?: Error }>({})
  const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const search = async (e?: React.FormEvent, f0 = f) => {
    e?.preventDefault()
    const f = f0
    if (!f.from || !f.to) return setRes({ error: new Error('Choose both airports from the list.') })
    setRes({ loading: true }); setAdded({})
    const { round, key, return: ret, ...q } = f
    try { setRes(await api('/api/flights', { ...q, ...(round && { return: ret }), ...(key && { tripId, key }) })) } catch (error) { setRes({ error: error as Error }) }
  }
  const choose = async (o: FlightOffer) => { try { await api(`/api/trips/${tripId}`, { type: 'selectFlight', key: f.key, offerId: o.offerId }); load.reload(); setAdded({ msg: `${o.airline} added to your trip.` }) } catch (e) { setAdded({ error: e as Error }) } }
  // From a journey of the trip: fill the form in with it and search straight away.
  const from = (a: string, b: string, j: Trip['journeys'][number]) => { const x = { ...f, from: a, to: b, depart: j.depart, return: j.return ?? j.depart, round: !!j.return, adults: t!.config.adults, childrenAges: t!.config.childrenAges, key: j.id }; setF(x); search(undefined, x); document.getElementById('any')?.scrollIntoView({ behavior: 'smooth' }) }
  const mins = (o: FlightOffer) => o.slices.reduce((s, x) => { const m = x.duration?.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/); return s + (m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0) }, 0)
  const list = (res.offers ?? []).filter((o) => !nonstop || o.slices.every((s) => !s.stops)).sort((a, b) => (sort === 'price' ? a.total - b.total : mins(a) - mins(b)))
  return (
    <div className="page"><PageHead title="Get there" photo={shot('nepal')}>See the route, the distance and the time in the air, then compare live fares for your exact dates.</PageHead>
      {!!trips.data?.trips.length && <div className="mt-10 max-w-md"><TripPicker trips={trips.data.trips} value={tripId} onChange={(id) => { setTripId(id); up({ key: '' }); setRes({}) }} /></div>}
      {tripId && (load.error ? <div className="mt-6"><Notice error={load.error} retry={load.reload} /></div> : t ? <Journeys t={t} onTrip={setT} onSearch={live ? from : undefined} /> : <div className="mt-6"><Loading>Working out the flights</Loading></div>)}
      {tripId && <h2 id="any" className="mt-16 scroll-mt-28">Search any other route</h2>}
      <form onSubmit={search} className="card mt-10 grid p-5 shadow-(--shadow-lift) md:p-7 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="field"><span>From</span><AirportSearch label="From" value={f.from} onPick={(from) => up({ from })} /></div><div className="field"><span>To</span><AirportSearch label="To" value={f.to} onPick={(to) => up({ to })} /></div>
        <label className="field">Depart<input type="date" className="input" required min={inDays(0)} value={f.depart} onChange={(e) => up({ depart: e.target.value })} /></label>
        <label className="field"><span className="flex justify-between">Return<span className="flex items-center gap-1.5"><input type="checkbox" className="accent-ocean" checked={f.round} onChange={(e) => up({ round: e.target.checked })} />Round trip</span></span><input type="date" className="input" min={f.depart} disabled={!f.round} value={f.return} onChange={(e) => up({ return: e.target.value })} /></label>
        <label className="field">Cabin<select className="input" value={f.cabin} onChange={(e) => up({ cabin: e.target.value })}><option value="economy">Economy</option><option value="premium_economy">Premium economy</option><option value="business">Business</option><option value="first">First</option></select></label>
        <Num label="Adults" value={f.adults} min={1} max={9} onChange={(adults) => up({ adults })} />
        <button className="btn" disabled={res.loading}>Search flights</button>
      </form>
      <div className="mt-8 space-y-3">{res.loading && <Loading>Checking the route</Loading>}{res.error && <Notice error={res.error} retry={() => search()} />}{added.error && <Notice error={added.error} />}{added.msg && <p role="status">{added.msg} <Link className="link" href={`/trips/${tripId}`}>Open itinerary</Link></p>}
</div>
      {res.links && <Fares key={res.links[0].url} r={res as FareLinks} />}
      {res.offers && (res.offers.length === 0 ? <p>No airline offered this route on these dates. Try a nearby airport or date.</p> : <>
        {res.offers[0].status === 'test_quote' && <Notice><p>This server uses a test key. These flights are test data and cannot be booked.</p></Notice>}
        <div className="mt-6 flex flex-wrap items-center gap-5 border-y border-line py-4"><label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-ocean" checked={nonstop} onChange={(e) => setNonstop(e.target.checked)} />Nonstop only</label><button className="choice" aria-pressed={sort === 'price'} onClick={() => setSort('price')}>Cheapest first</button><button className="choice" aria-pressed={sort === 'time'} onClick={() => setSort('time')}>Fastest first</button></div>
        <ul>{list.map((o) => <li key={o.offerId} className="card mt-4 grid gap-4 p-6 md:grid-cols-[1fr_auto]">
          <div className="space-y-3"><h3>{o.airline}</h3>{o.slices.map((s, i) => { const a = s.segments[0], z = s.segments.at(-1)!; return <div key={i} className="num"><p className="text-lg">{time(a.departs)} {a.from} to {time(z.arrives)} {z.to} <span className="text-sm text-mist">{day(a.departs.slice(0, 10))}, {iso(s.duration)}, {s.stops ? `${s.stops} stop${s.stops > 1 ? 's' : ''} in ${s.segments.slice(0, -1).map((g) => g.to).join(', ')}` : 'nonstop'}</span></p><p className="text-sm text-mist">{s.segments.map((g) => `${g.airline} ${g.flightNumber}`).join(', ')}</p></div> })}
            <p className="text-sm">{o.baggage.length ? o.baggage.join(', ') + ' per person' : 'Baggage not stated'}. {o.refundable == null ? 'Refund terms not stated' : o.refundable ? 'Refundable, fees may apply' : 'Non-refundable'}. {o.changeable == null ? 'Change terms not stated' : o.changeable ? 'Changes allowed' : 'No changes'}.</p><PriceTag o={o} /></div>
          <div className="num md:text-right"><p className="text-2xl font-semibold">{money(o.total, o.currency)}</p><p className="text-sm text-mist">{o.tax != null && `includes ${money(o.tax, o.currency)} tax`}</p><div className="mt-3 flex flex-wrap gap-4 md:flex-col md:items-end md:gap-2">{f.key && <button className="btn btn-small" onClick={() => choose(o)}>Use for this trip</button>}<a className="link" target="_blank" rel="noreferrer" href={o.bookingUrl}>Look it up on Google Flights</a></div></div></li>)}{!list.length && <li className="py-6 text-mist">No nonstop flights on these dates.</li>}</ul></>)}
    </div>
  )
}
