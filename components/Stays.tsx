'use client'
import dynamic from 'next/dynamic'
import { useMemo, useState } from 'react'
import type { Place, Stays as Kind } from '@/lib/types'
import { Icon } from './Icon'
const MapView = dynamic(() => import('./MapView'), { ssr: false })

export type Bookable = Place & { bookingUrl: string; km?: number }
const KINDS: Record<Kind, [string, string]> = { hotel: ['Hotel', 'Hotels'], resort: ['Resort', 'Resorts'], hostel: ['Hostel', 'Hostels'], guesthouse: ['Guesthouse', 'Guesthouses'], apartment: ['Apartment', 'Apartments'], villa: ['Chalet or villa', 'Chalets and villas'], camp: ['Hut', 'Huts'] }
type P = {
  places: Bookable[]; mapDown?: boolean; note?: string; km?: number; cityUrl: string; links: { name: string; url: string }[]; nearTown?: { id: number; name: string; km: number }; onNear: (t: { id: number; name: string }) => void
  city: string; currency: string; nights: number; onUse?: (p: Bookable, perNight: number | null) => Promise<void>
}
const Links = ({ links }: { links: P['links'] }) => <div className="mt-5 flex flex-wrap gap-3">{links.map((l, i) => <a key={l.name} className={i ? 'btn btn-quiet' : 'btn'} href={l.url} target="_blank" rel="noreferrer">{l.name}</a>)}</div>

/** Real places to stay from the map. Rates live on the booking site, so the traveller brings the price back. */
export default function Stays({ places, mapDown, note, km = 8, cityUrl, links, nearTown, onNear, city, currency, nights, onUse }: P) {
  const [name, setName] = useState('')
  const [stars, setStars] = useState(0)
  const [kind, setKind] = useState<Kind | 'all'>('all')
  const [near, setNear] = useState(0)
  const [want, setWant] = useState<string[]>([])
  const [n, setN] = useState(30)
  const [pick, setPick] = useState<string | null>(null)
  const [price, setPrice] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const kinds = useMemo(() => (Object.keys(KINDS) as Kind[]).flatMap((k) => { const c = places.filter((p) => p.stay === k).length; return c ? [[k, c] as const] : [] }), [places])
  const extras = useMemo(() => { const m = new Map<string, number>(); places.forEach((p) => p.amenities?.forEach((a) => m.set(a, (m.get(a) ?? 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]) }, [places])
  const list = useMemo(() => places.filter((p) => (p.stars ?? 0) >= stars && (kind === 'all' || p.stay === kind) && (!near || (p.km ?? 0) <= near) && want.every((a) => p.amenities?.includes(a)) && p.name.toLowerCase().includes(name.trim().toLowerCase())), [places, stars, kind, near, want, name])
  const pins = useMemo(() => list.slice(0, n).map(({ id, name, lat, lng }) => ({ id, name, lat, lng, kind: 'hotel' as const })), [list, n])
  if (mapDown) return <section className="mt-6 max-w-[62ch]"><h2>The hotel map is not answering</h2><p className="mt-3">OpenStreetMap's servers are busy, so Voyara cannot list places to stay in {city} right now. Search again in a minute, or look for live prices for your dates here.</p><Links links={links} /></section>
  if (!places.length) return (
    <section className="mt-6 max-w-[62ch]"><h2>Nowhere to stay is mapped near {city}</h2>
      <p className="mt-3">OpenStreetMap lists no hotel, guesthouse, hostel or apartment within {km} km. That does not mean there is none: small places are often missing from the map. These sites may have rooms for your dates.</p>
      <Links links={links} />
      {nearTown && <p className="mt-5">The nearest larger town is {nearTown.name}, {nearTown.km} km away. <button className="link" onClick={() => onNear(nearTown)}>Look in {nearTown.name} instead</button></p>}
    </section>)
  const use = async (p: Bookable) => { setBusy(true); await onUse!(p, +price[p.id] > 0 ? +price[p.id] : null); setBusy(false) }
  return (
    <section className="mt-6">
      {note && <p className="mb-3 max-w-[68ch] text-amber">{note}</p>}
      <p className="max-w-[68ch]">These places are real and mapped by OpenStreetMap, nearest to the centre first{km > 8 ? `. Few are mapped close by, so this reaches ${km} km out` : ''}. Voyara has no price or availability feed, so each one opens on Booking.com with your dates and party filled in.{onUse && ' Enter the rate you see there and your budget will count it.'}</p>
      <div className="mt-6 space-y-4 border-y border-line py-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Type of stay"><button className="choice" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>All {places.length}</button>{kinds.map(([k, c]) => <button key={k} className="choice" aria-pressed={kind === k} onClick={() => setKind(k)}>{KINDS[k][1]} {c}</button>)}</div>
        <div className="flex flex-wrap items-end gap-4">
          <label className="field w-56">Name<input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="field w-40">Star rating<select className="input" value={stars} onChange={(e) => setStars(+e.target.value)}><option value={0}>Any or unrated</option><option value={3}>3 and up</option><option value={4}>4 and up</option><option value={5}>5</option></select></label>
          <label className="field w-44">Distance from centre<select className="input" value={near} onChange={(e) => setNear(+e.target.value)}><option value={0}>Any</option>{[1, 3, 8, 25].filter((x) => x < km).map((x) => <option key={x} value={x}>Within {x} km</option>)}</select></label>
          <a className="btn btn-quiet sm:ml-auto" href={cityUrl} target="_blank" rel="noreferrer">All live prices in {city}</a>
        </div>
        {extras.length > 0 && <div><p className="mb-1.5 text-sm text-mist">Amenities the map records. Most places list none, so a filter hides those too.</p><div className="flex flex-wrap gap-2">{extras.map(([a, c]) => <button key={a} className="choice" aria-pressed={want.includes(a)} onClick={() => setWant(want.includes(a) ? want.filter((x) => x !== a) : [...want, a])}>{a} {c}</button>)}</div></div>}
      </div>
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div><ul>{list.slice(0, n).map((p) => (
          <li key={p.id} className={`card mb-4 p-5 md:p-6 ${pick === p.id ? 'border-ocean!' : ''}`}>
            <div className="flex items-start justify-between gap-4"><h3 className="text-[1.7rem]!">{p.name}</h3><button className="-mr-1 grid size-10 shrink-0 place-items-center rounded-full bg-tint text-sea transition-colors hover:bg-ocean hover:text-white" aria-label={`Show ${p.name} on the map`} title="Show on map" onClick={() => setPick(p.id)}><Icon name="pin" className="size-4.5" /></button></div>
            <p className="text-sm text-mist">{[KINDS[p.stay ?? 'hotel'][0], p.stars ? `${p.stars} ${p.stars === 1 ? 'star' : 'stars'}` : 'No star rating on the map', p.km != null && `${p.km < 1 ? `${Math.round(p.km * 1000)} m` : `${p.km.toFixed(1)} km`} from the centre`, p.address].filter(Boolean).join('. ')}</p>
            {!!p.amenities?.length && <p className="text-sm text-mist">{p.amenities.join(', ')}</p>}
            <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3">
              <a className="btn btn-quiet btn-small" href={p.bookingUrl} target="_blank" rel="noreferrer">See live price<Icon name="arrow" className="size-4" /></a>
              {p.website && /^https?:/.test(p.website) && <a className="link py-2" href={p.website} target="_blank" rel="noreferrer">Own website</a>}
              {onUse && <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); use(p) }}><label className="field w-44">Rate per night, all rooms ({currency})<input className="input num" type="number" min={1} step="any" placeholder="Optional" value={price[p.id] ?? ''} onChange={(e) => setPrice({ ...price, [p.id]: e.target.value })} /></label><button className="btn" disabled={busy}>Use for {nights} {nights === 1 ? 'night' : 'nights'}</button></form>}
            </div>
          </li>))}{!list.length && <li className="py-6 text-mist">Nothing matches these filters.</li>}</ul>
          {list.length > n && <button className="btn btn-quiet mt-6" onClick={() => setN(n + 30)}>Show more</button>}
          <h3 className="mt-10">Look elsewhere</h3><p className="mt-1 text-mist">Homes and small rentals are rarely on the map.</p><Links links={links} /></div>
        {pins.length > 0 && <MapView className="h-96 lg:sticky lg:top-24 lg:h-[calc(100dvh-9rem)]" flat fit center={pins[0]} pins={pins} selected={pick} onSelect={setPick} />}
      </div>
    </section>
  )
}
