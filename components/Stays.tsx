'use client'
import dynamic from 'next/dynamic'
import { useMemo, useState } from 'react'
import type { Place } from '@/lib/types'
const MapView = dynamic(() => import('./MapView'), { ssr: false })

export type Bookable = Place & { bookingUrl: string }

/** Real hotels from the map. Rates live on the booking site, so the traveller brings the price back. */
export default function Stays({ places, mapDown, cityUrl, city, currency, nights, onUse }: { places: Bookable[]; mapDown?: boolean; cityUrl: string; city: string; currency: string; nights: number; onUse?: (p: Bookable, perNight: number | null) => Promise<void> }) {
  const [name, setName] = useState('')
  const [stars, setStars] = useState(0)
  const [n, setN] = useState(30)
  const [pick, setPick] = useState<string | null>(null)
  const [price, setPrice] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const list = useMemo(() => places.filter((p) => (p.stars ?? 0) >= stars && p.name.toLowerCase().includes(name.trim().toLowerCase())), [places, stars, name])
  const pins = useMemo(() => list.slice(0, n).map(({ id, name, lat, lng }) => ({ id, name, lat, lng, kind: 'hotel' as const })), [list, n])
  if (mapDown) return <section className="mt-6 max-w-[62ch]"><h2>The hotel map is not answering</h2><p className="mb-5 mt-3">OpenStreetMap's servers are busy, so Voyara cannot list hotels in {city} right now. Search again in a minute, or go straight to live prices for your dates.</p><a className="btn" href={cityUrl} target="_blank" rel="noreferrer">See live prices in {city}</a></section>
  const use = async (p: Bookable) => { setBusy(true); await onUse!(p, +price[p.id] > 0 ? +price[p.id] : null); setBusy(false) }
  return (
    <section className="mt-6">
      <p className="max-w-[68ch]">These hotels are real and mapped by OpenStreetMap, nearest to the centre first. Voyara has no price feed, so each one opens on Booking.com with your dates and party filled in.{onUse && ' Enter the rate you see there and your budget will count it.'}</p>
      <div className="mt-6 flex flex-wrap items-end gap-4 border-y border-line py-4">
        <label className="field w-56">Hotel name<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field w-40">Star rating<select className="input" value={stars} onChange={(e) => setStars(+e.target.value)}><option value={0}>Any or unrated</option><option value={3}>3 and up</option><option value={4}>4 and up</option><option value={5}>5</option></select></label>
        <a className="btn btn-quiet sm:ml-auto" href={cityUrl} target="_blank" rel="noreferrer">All live prices in {city}</a>
      </div>
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div><ul>{list.slice(0, n).map((p) => (
          <li key={p.id} className={`border-b border-line py-5 ${pick === p.id ? 'bg-panel' : ''}`}>
            <h3>{p.name}</h3>
            <p className="text-sm text-mist">{[p.stars ? `${p.stars} ${p.stars === 1 ? 'star' : 'stars'}` : 'No star rating on the map', p.address].filter(Boolean).join('. ')}</p>
            <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3">
              <a className="link py-2" href={p.bookingUrl} target="_blank" rel="noreferrer">See live price</a>
              {p.website && /^https?:/.test(p.website) && <a className="link py-2" href={p.website} target="_blank" rel="noreferrer">Hotel website</a>}
              <button className="link py-2" onClick={() => setPick(p.id)}>Show on map</button>
              {onUse && <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); use(p) }}><label className="field w-44">Rate per night, all rooms ({currency})<input className="input num" type="number" min={1} step="any" placeholder="Optional" value={price[p.id] ?? ''} onChange={(e) => setPrice({ ...price, [p.id]: e.target.value })} /></label><button className="btn" disabled={busy}>Use for {nights} {nights === 1 ? 'night' : 'nights'}</button></form>}
            </div>
          </li>))}{!list.length && <li className="py-6 text-mist">{places.length ? 'No hotel matches these filters.' : `OpenStreetMap lists no hotels near ${city}. Use the live price link instead.`}</li>}</ul>
          {list.length > n && <button className="btn btn-quiet mt-6" onClick={() => setN(n + 30)}>Show more hotels</button>}</div>
        {pins.length > 0 && <MapView className="h-96 lg:sticky lg:top-24 lg:h-[calc(100dvh-9rem)]" flat fit center={pins[0]} pins={pins} selected={pick} onSelect={setPick} />}
      </div>
    </section>
  )
}
