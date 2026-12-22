'use client'
import { useEffect, useState } from 'react'
import { api, day, duration, money } from '@/lib/client'
import { flightLinks } from '@/lib/links'
import type { Trip } from '@/lib/trips'
import { AirportSearch, Notice } from './ui'

type J = Trip['journeys'][number]
const date = (d: string) => day(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

function Journey({ j, t, onTrip, onSearch }: { j: J; t: Trip; onTrip: (t: Trip) => void; onSearch?: (from: string, to: string, j: J) => void }) {
  const [from, setFrom] = useState(j.from?.iata), [to, setTo] = useState(j.to?.iata)
  const [v, setV] = useState(''), [s, set] = useState<{ busy?: boolean; error?: Error }>({})
  const c = t.config, links = from && to ? flightLinks({ from, to, depart: j.depart, return: j.return, adults: c.adults, childrenAges: c.childrenAges, cabin: 'economy' }) : []
  const save = async (total: number | null) => { set({ busy: true }); try { onTrip(await api<Trip>(`/api/trips/${t.id}`, { type: 'setFare', journey: j.id, total })); setV(''); set({}) } catch (error) { set({ error: error as Error }) } }
  const port = (label: string, value: string, list: J['more']['from'], pick: (x: string) => void) => list.length > 1
    ? <label className="field">{label}<select className="input" value={value} onChange={(e) => pick(e.target.value)}>{list.map((p) => <option key={p.iata} value={p.iata}>{p.iata}, {p.name.replace(/ Airport$/, '')}{p.away > 0 && ` (${p.away} km away)`}</option>)}</select></label>
    : <div className="field"><span>{label}</span><p className="flex min-h-11.5 items-center text-base text-ink">{list[0]?.iata}, {list[0]?.name.replace(/ Airport$/, '')}</p></div>
  return (
    <li className="grid gap-x-10 gap-y-5 border-t border-line py-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <div><h3 className="font-place text-[1.9rem]! font-normal!">{j.title}</h3>
        <p className="mt-1">{date(j.depart)}{j.return && ` to ${date(j.return)}`}</p>
        <p className="num mt-1 text-sm text-mist">{j.km.toLocaleString('en')} km in a straight line{j.minutes > 0 && `, about ${duration(Math.round(j.minutes / 5) * 5)} in the air${j.return ? ' each way' : ''} if nonstop`}</p>
        {j.note && <p className="mt-1 text-sm text-amber">{j.note}</p>}</div>
      <div className="space-y-4">
        {j.from && j.to && <><div className="grid gap-3 sm:grid-cols-2">{port('From', from!, j.more.from, setFrom)}{port('To', to!, j.more.to, setTo)}</div>
          <div className="flex flex-wrap gap-2">{onSearch && <button className="btn btn-small" onClick={() => onSearch(from!, to!, j)}>Search fares here</button>}{links.map((l, i) => <a key={l.name} className={`btn btn-small ${i || onSearch ? 'btn-quiet' : ''}`} href={l.url} target="_blank" rel="noreferrer">Live fares on {l.name}</a>)}</div></>}
        {j.flight ? <p>{j.flight.airline}, {money(j.flight.total, j.flight.currency)}{j.flight.status === 'test_quote' && <b className="text-amber"> test data</b>}</p>
          : j.fare ? <p className="flex flex-wrap items-center gap-x-4 gap-y-1"><span><b className="num">{money(j.fare.total, j.fare.currency)}</b> for everyone, entered by you</span><button className="link text-sm" disabled={s.busy} onClick={() => save(null)}>Remove</button></p>
          : <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); save(+v) }}><label className="field w-56">Fare you found, for everyone ({c.currency})<input className="input num" type="number" min={1} step="any" required value={v} onChange={(e) => setV(e.target.value)} /></label><button className="btn btn-quiet" disabled={s.busy}>Add to budget</button></form>}
        {s.error && <Notice error={s.error} />}
      </div>
    </li>
  )
}

/** Every flight or crossing this trip needs, worked out from its stops, with a fare for each. */
export default function Journeys({ t, onTrip, onSearch }: { t: Trip; onTrip: (t: Trip) => void; onSearch?: (from: string, to: string, j: J) => void }) {
  const home = t.config.originAirport || t.config.originCity
  const [edit, setEdit] = useState(!home), [error, setError] = useState<Error>()
  useEffect(() => setEdit(!home), [home])
  const leave = async (originAirport: string, originCity: string) => { setError(undefined); try { onTrip(await api<Trip>(`/api/trips/${t.id}`, { type: 'update', patch: { originAirport, originCity } })) } catch (e) { setError(e as Error) } }
  return (
    <section className="mt-12" aria-labelledby="journeys"><div className="flex flex-wrap items-end justify-between gap-4"><h2 id="journeys">Flights for {t.title}</h2>
      {!edit && <p>Leaving from {t.config.originCity ?? t.config.originAirport}. <button className="link" onClick={() => setEdit(true)}>Change</button></p>}</div>
      {edit && <div className="mt-4 max-w-sm"><p className="mb-1.5 text-mist">Which city do you leave from?</p><AirportSearch label="Leaving from" onPick={leave} /></div>}
      {error && <div className="mt-3"><Notice error={error} /></div>}
      {t.journeys.length ? <ul className="mt-6 border-b border-line">{t.journeys.map((j) => <Journey key={`${j.id}${j.sig}${j.from?.iata}${j.to?.iata}`} j={j} t={t} onTrip={onTrip} onSearch={onSearch} />)}</ul> : home && <p className="mt-4 text-mist">This trip needs no flights: every stop can be reached by road from {t.config.originCity ?? t.config.originAirport}.</p>}
      <p className="mt-4 max-w-[70ch] text-sm text-mist">{t.live.flights ? 'Fares come from the connected provider and show when they were fetched.' : 'Voyara has no fare feed, so it never shows a fare of its own. The links open with your dates and party filled in.'} Times in the air are estimates.</p>
    </section>
  )
}
