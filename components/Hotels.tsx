'use client'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { api, CURRENCIES, day, inDays, money, useApi } from '@/lib/client'
import type { Trip } from '@/lib/trips'
import type { HotelOffer } from '@/lib/types'
import PageHead from './PageHead'
import { shot } from '@/lib/photos'
import Stays, { type Bookable } from './Stays'
import { CitySearch, type Hit, Loading, Notice, Num, TripPicker, type TripRow } from './ui'
const MapView = dynamic(() => import('./MapView'), { ssr: false })

const stamp = (s: string) => day(s, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export function PriceTag({ o }: { o: { status: string; retrievedAt: string; expiresAt: string; provider: string } }) {
  const old = Date.parse(o.expiresAt) < Date.now()
  return <span className={`text-sm ${o.status === 'test_quote' || old ? 'text-amber' : 'text-mist'}`}>{o.status === 'test_quote' ? 'Test data, not a real price' : old ? 'Quote expired, search again' : 'Live quote'}. {o.provider}, {stamp(o.retrievedAt)} UTC</span>
}

export default function Hotels({ initialCity }: { initialCity?: { id: number; name: string } }) {
  const sp = useSearchParams()
  const trips = useApi<{ trips: TripRow[] }>('/api/trips')
  const [tripId, setTripId] = useState(sp.get('trip') ?? '')
  const [stop, setStop] = useState(+(sp.get('stop') ?? 0))
  const trip = useApi<Trip>(tripId ? `/api/trips/${tripId}` : null)
  const prefs = useApi('/api/preferences')
  const [f, setF] = useState({ cityId: initialCity?.id ?? 0, cityName: initialCity?.name ?? '', checkin: inDays(45), checkout: inDays(48), adults: 2, rooms: 1, currency: 'USD', childrenAges: [] as number[] })
  const [res, setRes] = useState<{ offers?: HotelOffer[]; places?: Bookable[]; cityUrl?: string; mapDown?: boolean; note?: string; km?: number; links?: { name: string; url: string }[]; nearTown?: { id: number; name: string; km: number }; error?: Error; loading?: boolean }>({})
  const [sort, setSort] = useState('recommended')
  const [filter, setFilter] = useState({ tier: 'all', max: '', refundable: false, rating: 0 })
  const [cmp, setCmp] = useState<string[]>([])
  const [added, setAdded] = useState<{ msg?: string; error?: Error }>({})
  const [pick, setPick] = useState<string | null>(null)
  const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  useEffect(() => {
    const t = trip.data, s = t?.stops[stop]
    if (t && s) { up({ cityId: s.cityId, cityName: s.name, checkin: s.checkin, checkout: s.checkout, adults: t.config.adults, rooms: t.config.rooms, currency: t.config.currency, childrenAges: t.config.childrenAges }); setRes({}); setCmp([]) }
  }, [trip.data?.id, stop]) // eslint-disable-line react-hooks/exhaustive-deps
  const choosePlace = async (h: Hit) => {
    setRes({})
    if ((h.type === 'city' || h.type === 'place') && !h.wide) return up({ cityId: +h.id, cityName: h.name })
    // A whole country has no single hotel list: start from its main town and say so.
    try { const { stops: [s] } = await api(`/api/bases?type=${h.type}&id=${encodeURIComponent(h.id)}&nights=2`); up({ cityId: s.cityId, cityName: s.name }) } catch (error) { setRes({ error: error as Error }) }
  }
  const search = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!f.cityId) return setRes({ error: new Error('Choose a destination from the list first.') })
    setRes((r) => ({ ...r, error: undefined, loading: true })); setCmp([])
    try { setRes(await api('/api/hotels', { ...f, nationality: prefs.data?.nationality ?? 'US', ...(tripId && { tripId, key: String(stop) }) })) } catch (error) { setRes({ error: error as Error }) }
  }
  // Tiers are relative to this result set, so they hold in any city and currency.
  const tiers = useMemo(() => { const p = (res.offers ?? []).map((o) => o.perNight).sort((a, b) => a - b); return [p[Math.floor(p.length / 3)] ?? 0, p[Math.floor((p.length * 2) / 3)] ?? 0] }, [res.offers])
  const tier = (o: HotelOffer) => (o.perNight < tiers[0] ? 'budget' : o.perNight < tiers[1] ? 'premium' : 'luxury')
  const list = useMemo(() => (res.offers ?? []).filter((o) => (filter.tier === 'all' || tier(o) === filter.tier) && (!filter.max || o.perNight <= +filter.max) && (!filter.refundable || o.refundable) && (o.rating ?? 0) >= filter.rating)
    .sort((a, b) => (sort === 'price' ? a.total - b.total : sort === 'rating' ? (b.rating ?? 0) - (a.rating ?? 0) : (b.rating ?? 0) - b.total / (tiers[1] * 9 + 1) - ((a.rating ?? 0) - a.total / (tiers[1] * 9 + 1)))), [res.offers, filter, sort, tiers]) // eslint-disable-line react-hooks/exhaustive-deps
  const pins = useMemo(() => [...new Map(list.filter((o) => o.lat != null).slice(0, 60).map((o) => [o.providerHotelId, { id: o.providerHotelId, name: o.name, lat: o.lat!, lng: o.lng!, kind: 'hotel' as const }])).values()], [list])
  const choose = async (o: HotelOffer) => { setAdded({}); try { await api(`/api/trips/${tripId}`, { type: 'selectHotel', stop, offerId: o.offerId }); setAdded({ msg: `${o.name} is now your hotel in ${f.cityName}.` }) } catch (e) { setAdded({ error: e as Error }) } }
  const useStay = async (p: Bookable, perNight: number | null) => {
    setAdded({})
    const { bookingUrl: _, website, ...place } = p
    try { await api(`/api/trips/${tripId}`, { type: 'chooseStay', stop, place, perNight }); setAdded({ msg: `${p.name} is now your hotel in ${f.cityName}.${perNight ? '' : ' Add its rate later and the budget will count it.'}` }) } catch (e) { setAdded({ error: e as Error }) }
  }
  const compared = cmp.flatMap((id) => res.offers?.find((o) => o.offerId === id) ?? [])
  const rows: [string, (o: HotelOffer) => React.ReactNode][] = [['Total', (o) => money(o.total, o.currency)], ['Per night', (o) => money(o.perNight, o.currency)], ['Pay at hotel', (o) => (o.taxesExcluded ? money(o.taxesExcluded, o.currency) : 'None listed')], ['Guest rating', (o) => (o.rating ? `${o.rating} (${o.reviewCount ?? 0} reviews)` : 'None')], ['Room', (o) => o.room], ['Meals', (o) => o.board ?? 'Not stated'], ['Cancellation', (o) => (o.refundable ? 'Refundable' : o.refundable === false ? 'Non-refundable' : 'Not stated')]]
  return (
    <div className="page">
      <PageHead title="Somewhere good to sleep" photo={shot('santorini')}>Real hotels, guesthouses, apartments and huts, anywhere on Earth. A price only appears with its source and the time it was fetched; where there is none, you get a link to the live one for your dates.</PageHead>
      <form onSubmit={search} className="card mt-10 grid p-5 shadow-(--shadow-lift) md:p-7 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {!!trips.data?.trips.length && <TripPicker trips={trips.data.trips} value={tripId} onChange={(id) => { setTripId(id); setStop(0) }} />}
        {trip.data && tripId ? <label className="field">Stop<select className="input" value={stop} onChange={(e) => setStop(+e.target.value)}>{trip.data.stops.map((s, i) => <option key={i} value={i}>{s.name}, {day(s.checkin)}</option>)}</select></label> : <div className="field"><span>Destination</span><CitySearch value={f.cityName} onPick={choosePlace} /></div>}
        <label className="field">Check in<input type="date" className="input" required min={inDays(0)} disabled={!!tripId} value={f.checkin} onChange={(e) => up({ checkin: e.target.value })} /></label>
        <label className="field">Check out<input type="date" className="input" required min={f.checkin} disabled={!!tripId} value={f.checkout} onChange={(e) => up({ checkout: e.target.value })} /></label>
        {!tripId && <><Num label="Adults" value={f.adults} min={1} max={9} onChange={(adults) => up({ adults, rooms: Math.min(f.rooms, adults) })} /><Num label="Rooms" value={f.rooms} min={1} max={Math.min(5, f.adults)} onChange={(rooms) => up({ rooms })} /><label className="field">Currency<select className="input" value={f.currency} onChange={(e) => up({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label></>}
        <button className="btn" disabled={res.loading}>{res.offers ? 'Refresh prices' : 'Find a place'}</button>
      </form>
      <div className="mt-8 space-y-3">{res.loading && <Loading>Looking for hotels</Loading>}{res.error && <Notice error={res.error} retry={() => search()} />}{added.error && <Notice error={added.error} />}{added.msg && <p role="status">{added.msg} <Link className="link" href={`/trips/${tripId}`}>Open itinerary</Link></p>}</div>
      {res.places && <Stays key={f.cityId} places={res.places} mapDown={res.mapDown} note={res.note} km={res.km} links={res.links ?? []} nearTown={res.nearTown} onNear={(t) => up({ cityId: t.id, cityName: t.name })} cityUrl={res.cityUrl!} city={f.cityName} currency={f.currency} nights={Math.round((Date.parse(f.checkout) - Date.parse(f.checkin)) / 864e5)} onUse={tripId ? useStay : undefined} />}
      {res.offers && (res.offers.length === 0 ? <p>No rooms are available for these dates. Try other dates or fewer rooms.</p> : <>
        {res.offers[0].status === 'test_quote' && <Notice><p>This server uses a sandbox key. These results are test data and cannot be booked.</p></Notice>}
        <div className="mt-6 flex flex-wrap items-end gap-4 border-y border-line py-4">
          <div className="flex gap-2">{[['all', 'All'], ['budget', 'Budget'], ['premium', 'Premium'], ['luxury', 'Luxury']].map(([v, l]) => <button key={v} className="choice" aria-pressed={filter.tier === v} onClick={() => setFilter({ ...filter, tier: v })}>{l}</button>)}</div>
          <label className="field w-36">Max per night<input className="input" type="number" min={0} value={filter.max} onChange={(e) => setFilter({ ...filter, max: e.target.value })} /></label>
          <label className="field w-36">Guest rating<select className="input" value={filter.rating} onChange={(e) => setFilter({ ...filter, rating: +e.target.value })}><option value={0}>Any</option><option value={7}>7 and up</option><option value={8}>8 and up</option><option value={9}>9 and up</option></select></label>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="size-5 accent-ocean" checked={filter.refundable} onChange={(e) => setFilter({ ...filter, refundable: e.target.checked })} />Refundable only</label>
          <label className="field ml-auto w-44">Sort by<select className="input" value={sort} onChange={(e) => setSort(e.target.value)}><option value="recommended">Rating for the price</option><option value="price">Lowest price</option><option value="rating">Guest rating</option></select></label>
        </div>
        {compared.length > 1 && <div className="mt-6 overflow-x-auto"><table className="num w-full min-w-[36rem] text-left"><thead><tr><th className="p-2" /><>{compared.map((o) => <th key={o.offerId} className="p-2 font-place text-xl font-medium">{o.name}</th>)}</></tr></thead><tbody>{rows.map(([l, fn]) => <tr key={l} className="border-t border-line"><th className="p-2 font-normal text-mist">{l}</th>{compared.map((o) => <td key={o.offerId} className="p-2">{fn(o)}</td>)}</tr>)}</tbody></table></div>}
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <ul>{list.slice(0, 40).map((o) => (
            <li key={o.offerId} className={`grid gap-4 border-b border-line py-6 sm:grid-cols-[11rem_1fr] ${pick === o.providerHotelId ? 'bg-panel' : ''}`}>
              {o.photo ? <img src={o.photo} alt={o.name} loading="lazy" className="h-32 w-full rounded-[14px] object-cover" /> : <div className="grid h-32 place-items-center rounded-[14px] bg-panel text-sm text-mist">No licensed photo</div>}
              <div><div className="flex justify-between gap-4"><div><h3>{o.name}</h3><p className="text-sm text-mist">{o.address}{o.stars && `. ${o.stars} stars`}{o.rating && `. Rated ${o.rating} by ${o.reviewCount ?? 0} guests`}</p></div><p className="num shrink-0 text-right"><b className="text-xl">{money(o.perNight, o.currency)}</b><span className="block text-sm text-mist">a night, {money(o.total, o.currency)} total</span></p></div>
                <p className="mt-2">{o.room}{o.board && `, ${o.board.toLowerCase()}`}. {o.refundable ? `Refundable${o.cancelBy ? ` until ${stamp(o.cancelBy.replace(' ', 'T'))}` : ''}` : o.refundable === false ? 'Non-refundable' : 'Cancellation terms not stated'}.</p>
                <p className="text-sm text-mist">{o.taxesExcluded ? `${money(o.taxesExcluded, o.currency)} more in taxes and fees due at the hotel` : 'No extra taxes listed by the provider'}{o.amenities.length > 0 && `. ${o.amenities.slice(0, 5).join(', ')}`}</p>
                <PriceTag o={o} />
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">{tripId && <button className="btn btn-small" onClick={() => choose(o)}>Use for this trip</button>}<a className="link" href={o.bookingUrl} target="_blank" rel="noreferrer">{o.bookingLinkKind === 'partner booking' ? 'Book with our partner' : 'Look it up on Booking.com'}</a><label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-ocean" checked={cmp.includes(o.offerId)} disabled={!cmp.includes(o.offerId) && cmp.length > 2} onChange={() => setCmp(cmp.includes(o.offerId) ? cmp.filter((x) => x !== o.offerId) : [...cmp, o.offerId])} />Compare</label></div></div>
            </li>))}{!list.length && <li className="py-6 text-mist">No offers match these filters.</li>}</ul>
          {pins.length > 0 && <MapView className="h-96 lg:sticky lg:top-24 lg:h-[calc(100dvh-9rem)]" flat fit center={pins[0]} pins={pins} selected={pick} onSelect={setPick} />}
        </div></>)}
    </div>
  )
}
