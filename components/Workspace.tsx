'use client'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { api, day, duration, money, useApi } from '@/lib/client'
import { isStay } from '@/lib/pure'
import type { Trip } from '@/lib/trips'
import type { Activity } from '@/lib/types'
import { shotNear } from '@/lib/photos'
import Chat from './Chat'
import DayFlight from './DayFlight'
import { Icon } from './Icon'
import type { Pin } from './MapView'
import { Photo } from './PageHead'
import PlanForm, { PACES } from './PlanForm'
import { Loading, Notice } from './ui'

const MapView = dynamic(() => import('./MapView'), { ssr: false })

function Item({ a, onRemove, busy }: { a: Activity; onRemove: () => void; busy: boolean }) {
  const t = a.travel
  return (
    <li className="relative pl-8">
      {/* The rail is the route: longer gaps are longer journeys. */}
      <span aria-hidden className="absolute bottom-0 left-[5px] top-0 w-0.5 bg-line" />
      {t && t.minutes > 0 && a.type !== 'transfer' && <p className="flex items-center text-sm text-mist" style={{ minHeight: `${Math.min(84, 26 + t.minutes * 0.6)}px` }}><span aria-hidden className="absolute left-[5px] w-0.5 bg-ocean/60" style={{ height: `${Math.min(84, 26 + t.minutes * 0.6)}px` }} />{t.km.toFixed(1)} km, {duration(t.minutes)}{t.basis === 'routed' ? ' by road' : <span className="ml-1.5 text-amber">{t.basis}</span>}</p>}
      <div className="relative flex gap-4 py-2.5">
        <span aria-hidden className={`absolute -left-8 top-[1.15rem] size-3 rounded-full ${a.type === 'sight' ? 'bg-ocean' : a.type === 'meal' ? 'bg-amber' : 'border-2 border-mist bg-paper'}`} />
        <time className="num w-12 shrink-0 pt-0.5 text-mist">{a.start}</time>
        <div className="min-w-0 flex-1"><p className="text-lg font-semibold leading-snug">{a.place?.id.startsWith('lm:') ? <Link className="hover:text-sea" href={`/explore/${a.place.id.slice(3)}`}>{a.title}</Link> : a.title}</p>
          <p className="text-sm text-mist">{duration(a.minutes)}{a.place?.openingHours && `. Hours: ${a.place.openingHours}`}{a.place?.fee && `. Entry: ${a.place.fee}`}{a.type === 'transfer' && t && `. ${Math.round(t.km)} km${t.basis === 'routed' ? ' by road' : ', straight-line estimate'}`}</p>
          {a.note && <p className="text-sm text-amber">{a.note}</p>}</div>
        {a.place && <button className="link shrink-0 self-start text-sm" disabled={busy} aria-label={`Remove ${a.title}`} onClick={onRemove}>Remove</button>}
      </div>
    </li>
  )
}

export default function Workspace({ id }: { id: string }) {
  const { data, error, loading, reload } = useApi<Trip>(`/api/trips/${id}`)
  const limited = useSearchParams().get('limited')
  const [trip, setTrip] = useState<Trip | null>(null)
  const [d, setD] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<Error>()
  const [chat, setChat] = useState(false)
  const [editing, setEditing] = useState(false), [flying, setFlying] = useState(false)
  const [route, setRoute] = useState<{ data?: any; error?: Error }>({})
  useEffect(() => { if (data) setTrip(data) }, [data])
  const run = async (action: object) => { setBusy(true); setErr(undefined); try { setTrip(await api(`/api/trips/${id}`, action)) } catch (e) { setErr(e as Error) } setBusy(false) }
  const cur = trip?.days[Math.min(d, trip.days.length - 1)]
  const stopI = trip && cur ? trip.stops.findIndex((s) => s.checkin <= cur.date && cur.date < s.checkout) : -1
  const stop = trip && (trip.stops[stopI] ?? trip.stops.at(-1)!)
  const hotel = trip && stopI >= 0 ? trip.selections.hotels?.[stopI] : undefined

  const pins: Pin[] = useMemo(() => {
    if (!cur || !stop) return []
    const ps = cur.activities.flatMap((a) => (a.place ? [a.place] : []))
    return [...(hotel?.lat ? [{ id: 'hotel', name: hotel.name, lat: hotel.lat, lng: hotel.lng!, kind: 'hotel' as const }] : []), ...ps.map((p, i) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, kind: p.kind, n: i + 1 })), ...(ps.length ? [] : [{ id: 'city', name: stop.name, lat: stop.lat, lng: stop.lng, kind: 'stop' as const }])]
  }, [cur, stop, hotel])
  useEffect(() => {
    setRoute({})
    if (pins.length < 2) return
    let live = true
    api('/api/route', { mode: 'drive', points: pins.slice(0, 12).map(({ lat, lng }) => ({ lat, lng })) }).then((data) => live && setRoute({ data }), (error) => live && setRoute({ error }))
    return () => { live = false }
  }, [pins])

  if (error && !trip) return <div className="page"><Notice error={error} retry={reload} /><Link className="link mt-4 inline-block" href="/trips">My trips</Link></div>
  if (!trip || !cur || !stop) return <div className="page"><Loading>Unfolding your itinerary</Loading></div>
  const b = trip.budget, look = shotNear(stop), rides = trip.journeys.filter((j) => j.depart === cur.date || j.return === cur.date || (cur.index === 0 && j.depart < cur.date))
  if (editing) return (
    <div className="page"><div className="flex flex-wrap items-end justify-between gap-4"><h1>Change this trip</h1><button className="btn btn-quiet" onClick={() => setEditing(false)}>Back without saving</button></div>
      <p className="mt-3 max-w-[62ch] text-mist">Voyara plans the days again around what you change. Places you added and hotels you chose stay on the trip.</p>
      <PlanForm trip={trip} onSaved={(t) => { setTrip(t); setD(0); setEditing(false); scrollTo(0, 0) }} /></div>
  )
  return (
    <div className="page max-w-[92rem]!">
      <div className="grid items-end gap-x-14 gap-y-8 md:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
        <div><h1>{trip.title}</h1><p className="mt-4 text-lg text-mist">{trip.days.length} days in {[...new Set(trip.stops.map((x) => x.name))].join(', ')}. {day(trip.days[0].date, { day: 'numeric', month: 'long' })} to {day(trip.days.at(-1)!.date, { day: 'numeric', month: 'long', year: 'numeric' })}, {b.travellers} {b.travellers > 1 ? 'travellers' : 'traveller'}.</p>
          <button className="btn btn-quiet btn-small mt-4" onClick={() => { setEditing(true); scrollTo(0, 0) }}>Change dates, travellers or stops</button><br />
          <Link href={`/budget?trip=${id}`} className="group mt-7 inline-flex items-center gap-4 rounded-[20px] bg-ivory py-4 pl-6 pr-4"><span><span className="num block font-place text-4xl leading-none">{money(b.total, b.currency)}</span><span className={`mt-1.5 block text-sm ${b.remaining != null && b.remaining < 0 ? 'text-coral' : 'text-mist'}`}>{b.remaining != null ? (b.remaining < 0 ? `${money(-b.remaining, b.currency)} over budget` : `${money(b.remaining, b.currency)} left`) : 'so far'}{b.missing.length > 0 && `, ${b.missing.length} costs still open`}</span></span><span className="grid size-10 place-items-center rounded-full bg-white text-sea transition-colors group-hover:bg-ocean group-hover:text-white"><Icon name="arrow" className="size-4" /></span></Link></div>
        {look && <Photo key={look.src} s={look} crop="aspect-16/9" />}
      </div>
      <div className="mt-6 space-y-3">
        {limited && <Notice><p>Some map data was missing or sparse while this trip was built, so a few days may be open. Add places from a stop's own page.</p></Notice>}
        {trip.unscheduled.length > 0 && <Notice><p>No room yet for {trip.unscheduled.join(', ')}. Add a day or choose a fuller pace.</p></Notice>}
        {err && <Notice error={err} />}
      </div>
      <div className="mt-12 grid gap-x-10 gap-y-8 lg:grid-cols-[10.5rem_minmax(0,1fr)_minmax(0,1fr)]">
      {/* Days run down the side like stops on a line; on a phone the line lies flat. */}
      <nav aria-label="Days" className="relative -mx-5 flex gap-1 overflow-x-auto px-5 lg:sticky lg:top-24 lg:mx-0 lg:max-h-[calc(100dvh-8rem)] lg:flex-col lg:gap-0 lg:self-start lg:overflow-y-auto lg:px-0">{trip.days.map((x, i) => <button key={i} aria-current={i === cur.index ? 'date' : undefined} onClick={() => setD(i)} className="group relative shrink-0 rounded-[14px] px-4 py-2 text-left text-mist transition-colors hover:text-sea aria-[current=date]:bg-tint aria-[current=date]:text-sea lg:rounded-none lg:bg-transparent! lg:py-2.5 lg:pl-8"><span aria-hidden className="absolute bottom-0 left-[7px] top-0 hidden w-0.5 bg-line group-first:top-1/2 group-last:bottom-1/2 lg:block" /><span aria-hidden className="absolute left-0.5 top-1/2 hidden size-3 -translate-y-1/2 rounded-full border-2 border-white bg-[#a9bccd] ring-1 ring-line group-aria-[current=date]:bg-ocean group-aria-[current=date]:ring-ocean lg:block" /><span className="block font-semibold">Day {i + 1}</span><span className="block text-sm">{day(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}</span></button>)}</nav>
        <section aria-busy={busy} className={busy ? 'opacity-60' : ''}>
          <div className="flex flex-wrap items-center justify-between gap-3"><h2>{cur.cityName}, day {cur.index + 1}</h2><div className="flex gap-1.5">{PACES.map(([p, l]) => <button key={p} disabled={busy} className="choice min-h-9! text-sm" aria-pressed={(trip.config.dayPace[cur.index] ?? trip.config.pace) === p} onClick={() => run({ type: 'setDayPace', day: cur.index, pace: p })}>{l}</button>)}</div></div>
          <ol className="mt-5">{cur.activities.map((a, i) => <Item key={i} a={a} busy={busy} onRemove={() => run({ type: 'removePlace', placeId: a.place!.id })} />)}</ol>
          <div className="mt-6 border-t border-line pt-5">
            {stopI >= 0 ? <><p className="text-sm text-mist">Tonight</p>{hotel ? <p>{hotel.name}{hotel.perNight != null && <>, <span className="num">{money(hotel.perNight, hotel.currency)}</span> a night</>}{hotel.status === 'test_quote' && <b className="text-amber"> test data</b>}. {isStay(hotel) && <><a className="link" href={hotel.bookingUrl} target="_blank" rel="noreferrer">{hotel.perNight == null ? 'See its live price' : 'Check the price again'}</a>. </>}<Link className="link" href={`/hotels?trip=${id}&stop=${stopI}`}>{hotel.perNight == null ? 'Enter a rate or change hotel' : 'Change hotel'}</Link></p> : <p>No hotel chosen. <Link className="link" href={`/hotels?trip=${id}&stop=${stopI}`}>Find a hotel in {stop.name}</Link></p>}</> : <p>You travel home today.{!trip.journeys.length && <> <Link className="link" href={`/flights?trip=${id}`}>Check flights</Link></>}</p>}
            {rides.length > 0 && <><p className="mt-4 text-sm text-mist">Flights today</p>{rides.map((j) => <p key={j.id}>{j.title}: {j.fare || j.flight ? <span className="num">{money((j.fare ?? j.flight!).total, (j.fare ?? j.flight!).currency)}</span> : 'no fare yet'}. <Link className="link" href={`/flights?trip=${id}`}>{j.fare || j.flight ? 'Change' : 'Find fares'}</Link></p>)}</>}
            <p className="mt-4 text-sm text-mist">Estimated spend today</p><p className="num">{money(dailySpend(trip, cur.index), b.currency)} <span className="text-sm text-mist">daily food, transport and extras{hotel?.perNight && stopI >= 0 ? ', plus your hotel' : ''}</span></p>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <button className="btn btn-quiet" disabled={busy} onClick={() => run({ type: 'addDays', cityId: cur.cityId, days: 1 })}>Add a day in {cur.cityName}</button>
            <button className="btn btn-quiet" disabled={busy || trip.config.stops.find((s) => s.cityId === cur.cityId)!.nights < 2} onClick={() => run({ type: 'addDays', cityId: cur.cityId, days: -1 })}>Remove a day</button>
            <Link className="btn btn-quiet" href={`/city/${cur.cityId}`}>Find more places</Link>
          </div>
        </section>
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="relative"><button className="btn btn-small absolute left-3 top-14 z-10 shadow-(--shadow-lift)" onClick={() => setFlying(true)}><Icon name="play" className="size-4" />Fly this day in 3D</button>
          <MapView className="h-[26rem] lg:h-[calc(100dvh-12rem)]" flat fit center={{ lat: trip.stops[0].lat, lng: trip.stops[0].lng }} zoom={12} pins={pins} line={route.data?.line} /></div>
          <p className="mt-2 text-sm text-mist">{route.data ? `Full day by road: ${route.data.km.toFixed(1)} km, ${duration(route.data.minutes)}. ${route.data.source}.` : route.error ? `${route.error.message} Distances in the list are straight-line estimates where marked.` : pins.length > 1 ? 'Finding the way' : ''}</p>
        </div>
      </div>
      <section className="mt-16 rounded-[24px] bg-ivory p-7 md:p-10"><h2>What this plan is based on</h2>
        <dl className="mt-5 grid gap-x-12 gap-y-6 md:grid-cols-3">{(['verified', 'estimated', 'unavailable'] as const).map((s) => { const rows = trip.evidence.filter((e) => e.status === s); return rows.length > 0 && <div key={s}><dt className={`font-semibold ${s === 'verified' ? 'text-moss' : s === 'estimated' ? 'text-amber' : 'text-coral'}`}>{{ verified: 'From a named source', estimated: 'Our estimate', unavailable: 'Not available' }[s]}</dt>{rows.map((e, i) => <dd key={i} className="mt-2"><b className="font-medium">{e.what}.</b> <span className="text-mist">{e.detail}</span></dd>)}</div> })}</dl>
      </section>
      <button className="btn fixed bottom-5 right-5 z-30 shadow-(--shadow-lift)" aria-expanded={chat} onClick={() => setChat(!chat)}><Icon name={chat ? 'close' : 'spark'} className="size-4.5" />{chat ? 'Close companion' : 'Ask the companion'}</button>
      {chat && <aside aria-label="Companion" className="fixed inset-x-3 bottom-20 z-30 float flex h-[min(34rem,70dvh)] flex-col p-5 sm:left-auto sm:w-[25rem]"><Chat tripId={id} onChange={reload} /></aside>}
      {flying && <DayFlight trip={trip} index={cur.index} pins={pins} line={route.data?.line} onDay={setD} onClose={() => setFlying(false)} />}
      {loading && <span className="sr-only" role="status">Updating</span>}
    </div>
  )
}

/** Per-day view of the same budget lines: daily categories spread evenly, plus tonight's hotel. */
function dailySpend(t: Trip, i: number) {
  const daily = t.budget.lines.filter((l) => ['food', 'local_transport', 'misc'].includes(l.category)).reduce((s, l) => s + (l.amount ?? 0), 0) / t.budget.days
  const date = t.days[i].date, k = t.stops.findIndex((s) => s.checkin <= date && date < s.checkout)
  const hotels = t.budget.lines.filter((l) => l.category === 'hotels')
  return daily + (k >= 0 && hotels.length === t.stops.length ? (hotels[k]?.amount ?? 0) / t.stops[k].nights : 0)
}
