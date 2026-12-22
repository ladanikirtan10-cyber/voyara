'use client'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { api, ApiError, duration, useApi } from '@/lib/client'
import { mapsLink } from '@/lib/links'
import type { Landmark } from '@/lib/landmarks'
import type { Trip } from '@/lib/trips'
import type { Place } from '@/lib/types'
import { Guide, Weather } from './Guide'
import type { Pin } from './MapView'
import { Loading, Notice, SaveButton, type TripRow } from './ui'

const MapView = dynamic(() => import('./MapView'), { ssr: false })
const Photoreal = dynamic(() => import('./Photoreal'), { ssr: false })
type Kind = Place['kind']
const KINDS: [Kind, string][] = [['sight', 'Attractions'], ['restaurant', 'Restaurants'], ['hotel', 'Hotels']]
const MODES = [['drive', 'Drive'], ['walk', 'Walk'], ['transit', 'Transit']] as const

export function AddToTrip({ place, cityId }: { place: Place; cityId?: number }) {
  const { data } = useApi<{ trips: TripRow[] }>('/api/trips')
  const [trip, setTrip] = useState('')
  const [state, setState] = useState<{ busy?: boolean; msg?: string; error?: Error; hotel?: string }>({})
  const id = trip || data?.trips[0]?.id || ''
  if (data && !data.trips.length) return <Link className="btn w-full" href={`/plan?include=${encodeURIComponent(place.id)}${cityId ? `&city=${cityId}` : ''}`}>Start a trip with {place.name}</Link>
  const add = async () => {
    setState({ busy: true })
    try {
      const t = await api<Trip>(`/api/trips/${id}`, { type: 'addPlace', place: { ...place, website: place.website || undefined } })
      setState({ msg: t.unscheduled.includes(place.name) ? 'Added, but no day has room for it yet. Add a day or remove something.' : `Added to ${t.title}.` })
      const h = Object.values(t.selections.hotels ?? {}).find((x) => x.lat != null)
      if (h) api('/api/route', { mode: 'drive', points: [{ lat: h.lat, lng: h.lng }, { lat: place.lat, lng: place.lng }] }).then((r) => setState((s) => ({ ...s, hotel: `${duration(r.minutes)} by car (${r.km.toFixed(1)} km) from ${h.name}` })), () => {})
    } catch (e) { setState({ error: e as Error }) }
  }
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <select aria-label="Trip" className="input" value={id} onChange={(e) => setTrip(e.target.value)}>{data?.trips.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
        <button className="btn" disabled={!id || state.busy} onClick={add}>{state.busy ? 'Adding' : 'Add to trip'}</button>
      </div>
      {state.msg && <p role="status" className="text-sm">{state.msg} <Link className="link" href={`/trips/${id}`}>Open itinerary</Link></p>}
      {state.hotel && <p className="text-sm text-mist">{state.hotel}</p>}
      {state.error && <Notice error={state.error} />}
    </div>
  )
}

function LandmarkInfo({ l }: { l: Landmark }) {
  const { data, error, loading, reload } = useApi(`/api/landmark/${l.slug}`)
  const osm = useApi<{ places: Place[] }>(`/api/nearby?lat=${l.lat}&lng=${l.lng}&kind=sight&radius=300`)
  const match = osm.data?.places.find((p) => p.openingHours || p.fee || p.website)
  const same = match && (match.name.toLowerCase().includes(l.name.toLowerCase().slice(0, 8)) || l.name.toLowerCase().includes(match.name.toLowerCase().slice(0, 8))) ? match : undefined
  const a = data?.article
  const history = a && Object.entries(a.sections as Record<string, string>).find(([k]) => /^(history|origin|construction|background)/i.test(k))
  const site = same?.website
  return (
    <div className="space-y-7">
      {loading && <Loading>Opening the article</Loading>}
      {error && <Notice error={error} retry={reload} />}
      {data?.photos.length > 0 && <div className="-mx-6 flex snap-x gap-2 overflow-x-auto px-6" tabIndex={0} aria-label="Photographs">{data.photos.map((p: any) => <figure key={p.url} className="w-72 shrink-0 snap-start"><img loading="lazy" src={p.url} alt={p.title} className="h-48 w-full object-cover" /><figcaption className="mt-1 line-clamp-2 text-xs text-mist"><a href={p.page} target="_blank" rel="noreferrer" className="underline">{p.artist}, {p.license}</a></figcaption></figure>)}</div>}
      {a && <div><p className="prose-text">{a.intro.split('\n').slice(0, 2).join('\n\n')}</p>{history && <details className="mt-4"><summary className="link">Read its history</summary><p className="prose-text mt-3">{history[1].slice(0, 2400)}</p></details>}<p className="mt-3 text-sm text-mist">From <a className="link" href={a.url} target="_blank" rel="noreferrer">{a.source}</a></p></div>}
      <dl className="grid grid-cols-[8rem_1fr] gap-y-3 border-t border-line pt-5">
        <dt className="text-mist">Location</dt><dd className="num"><a className="link" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${l.lat}&mlon=${l.lng}#map=16/${l.lat}/${l.lng}`}>{l.lat.toFixed(4)}, {l.lng.toFixed(4)}</a></dd>
        <dt className="text-mist">Time needed</dt><dd>About {duration(l.visitMinutes!)} <span className="text-sm text-amber">our planning estimate</span></dd>
        <dt className="text-mist">Hours</dt><dd>{osm.loading ? 'Checking' : same?.openingHours ?? 'Not published in our sources'}</dd>
        <dt className="text-mist">Entry fee</dt><dd>{osm.loading ? 'Checking' : same?.fee ?? 'Not published in our sources'}</dd>
        <dt className="text-mist">Check first</dt><dd>{site ? <a className="link" href={site} target="_blank" rel="noreferrer">Official site</a> : <a className="link" target="_blank" rel="noreferrer" href={`https://www.google.com/search?q=${encodeURIComponent(`${l.name} official site tickets opening hours`)}`}>Find the official site</a>}</dd>
      </dl>
      {same && <p className="text-sm text-mist">Hours and fee from OpenStreetMap contributors.</p>}
    </div>
  )
}

export default function Explorer(p: { kind: 'city' | 'landmark'; id: string; name: string; cityId?: number; cityName: string; country: { code: string; name: string }; at: { lat: number; lng: number }; zoom: number; pitch: number; range: number; arrive: boolean; landmarks: Landmark[]; tilesKey?: string }) {
  const [kind, setKind] = useState<Kind>('sight')
  const [picked, setPicked] = useState<string | null>(p.kind === 'landmark' ? `lm:${p.id}` : null)
  const [photo, setPhoto] = useState(!!p.tilesKey)
  const [tour, setTour] = useState<string[]>([])
  const [mode, setMode] = useState<'drive' | 'walk' | 'transit'>('drive')
  const [route, setRoute] = useState<{ data?: any; error?: ApiError; loading?: boolean }>({})
  const near = useApi<{ places: Place[] }>(`/api/nearby?lat=${p.at.lat}&lng=${p.at.lng}&kind=${kind}&radius=${p.kind === 'city' ? 5000 : 1500}`)
  const places: Place[] = useMemo(() => [...p.landmarks, ...(near.data?.places ?? [])], [p.landmarks, near.data])
  const byId = useMemo(() => new Map(places.map((x) => [x.id, x])), [places])
  const [kept, setKept] = useState(new Map<string, Place>()) // tour stops survive switching category
  const get = (id: string) => byId.get(id) ?? kept.get(id)
  const pins: Pin[] = useMemo(() => {
    const all = new Map<string, Place>([...kept, ...byId])
    return [...all.values()].map((x) => ({ id: x.id, name: x.name, lat: x.lat, lng: x.lng, kind: x.kind, n: tour.indexOf(x.id) + 1 || undefined }))
  }, [byId, kept, tour])

  useEffect(() => {
    const pts = tour.map((id) => kept.get(id)!).filter(Boolean)
    if (pts.length < 2) return setRoute({})
    let live = true
    setRoute({ loading: true })
    api('/api/route', { mode, points: pts.map(({ lat, lng }) => ({ lat, lng })) }).then((data) => live && setRoute({ data }), (error) => live && setRoute({ error }))
    return () => { live = false }
  }, [tour, mode, kept])
  const toggle = (x: Place) => { setKept((m) => new Map(m).set(x.id, x)); setTour((t) => (t.includes(x.id) ? t.filter((y) => y !== x.id) : t.length < 12 ? [...t, x.id] : t)) }
  const sel = picked ? get(picked) : undefined
  const mark = sel && p.landmarks.find((l) => l.id === sel.id)

  return (
    <div className="md:flex md:h-dvh">
      <div className="relative h-[58dvh] md:h-full md:flex-1">
        {photo && p.tilesKey ? <Photoreal apiKey={p.tilesKey} {...(mark ? { lat: mark.lat, lng: mark.lng, range: mark.range } : { ...p.at, range: p.range })} className="h-full" />
          : <MapView className="h-full" center={p.at} zoom={p.zoom} pitch={p.pitch} bearing={-20} arrive={p.arrive} pins={pins} selected={picked} onSelect={setPicked} line={route.data?.line} />}
        {p.tilesKey && <button className="btn btn-small absolute right-3 top-20 z-10" onClick={() => setPhoto(!photo)}>{photo ? 'Show map with places' : 'Show photorealistic 3D'}</button>}
      </div>
      <aside className="border-line bg-midnight px-6 pb-16 pt-6 md:h-full md:w-[27rem] md:overflow-y-auto md:border-l md:pt-20">
        <p className="text-mist"><Link className="link" href={`/country/${p.country.code}`}>{p.country.name}</Link>{p.kind === 'landmark' && p.cityId && <>, <Link className="link" href={`/city/${p.cityId}`}>{p.cityName}</Link></>}</p>
        <h1 className="mt-2 text-[clamp(2.2rem,4vw,3.2rem)]!">{p.name}</h1>
        <div className="mt-5 flex flex-wrap gap-2">
          <SaveButton id={`${p.kind}:${p.id}`} name={p.name} href={p.kind === 'city' ? `/city/${p.id}` : `/explore/${p.id}`} />
          {p.cityId && <Link className="btn btn-quiet" href={`/hotels?city=${p.cityId}`}>Hotels in {p.cityName}</Link>}
          {p.kind === 'city' && <Link className="btn" href={`/plan?city=${p.id}`}>Plan a trip here</Link>}
        </div>

        {sel && (
          <section className="mt-8 space-y-4 border-t border-line pt-6">
            {!(p.kind === 'landmark' && mark?.slug === p.id) && <div className="flex justify-between gap-3"><div><h2>{sel.name}</h2><p className="text-mist">{sel.cuisine ?? sel.category ?? sel.kind}</p></div><button className="link self-start text-sm" onClick={() => setPicked(null)}>Close</button></div>}
            {sel.kind !== 'hotel' && <AddToTrip key={`add:${sel.id}`} place={sel} cityId={p.cityId} />}
            <button className="btn btn-quiet w-full" onClick={() => toggle(sel)}>{tour.includes(sel.id) ? 'Remove from route' : 'Add to route on this map'}</button>
            {mark ? <LandmarkInfo key={`info:${mark.id}`} l={mark} /> : (
              <dl className="grid grid-cols-[7rem_1fr] gap-y-2">
                <dt className="text-mist">Hours</dt><dd>{sel.openingHours ?? 'Not published'}</dd>
                {sel.kind === 'sight' && <><dt className="text-mist">Entry fee</dt><dd>{sel.fee ?? 'Not published'}</dd></>}
                {sel.website && /^https?:/.test(sel.website) && <><dt className="text-mist">Website</dt><dd className="truncate"><a className="link" href={sel.website} target="_blank" rel="noreferrer">{new URL(sel.website).hostname}</a></dd></>}
                <dt className="text-mist">Source</dt><dd>{sel.source}</dd>
              </dl>
            )}
          </section>
        )}

        {tour.length > 0 && (
          <section className="mt-8 border-t border-line pt-6">
            <h3>Your route</h3>
            <ol className="mt-3 space-y-1">{tour.map((id, i) => <li key={id} className="flex items-baseline gap-3"><b className="num text-sea">{i + 1}</b><span className="flex-1">{get(id)?.name}{route.data?.legs[i - 1] && <span className="block text-sm text-mist">{route.data.legs[i - 1].km.toFixed(1)} km, {duration(route.data.legs[i - 1].minutes)} from the previous stop</span>}</span><button className="link text-sm" aria-label={`Remove ${get(id)?.name}`} onClick={() => setTour(tour.filter((x) => x !== id))}>Remove</button></li>)}</ol>
            <div className="mt-4 flex gap-2">{MODES.map(([m, l]) => <button key={m} className="choice" aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>)}</div>
            <div className="mt-3">{tour.length < 2 ? <p className="text-sm text-mist">Add a second place to draw the route.</p> : route.loading ? <Loading>Finding the way</Loading> : route.error?.code === 'no_timetables' ? <div><p>Timetables are not available inside Voyara. Open each leg in Google Maps:</p><ul className="mt-2">{tour.slice(1).map((id, i) => <li key={id}><a className="link inline-block py-1" target="_blank" rel="noreferrer" href={mapsLink([kept.get(tour[i])!, kept.get(id)!], 'transit')}>{get(tour[i])?.name} to {get(id)?.name}</a></li>)}</ul></div> : route.error ? <Notice error={route.error} /> : route.data && <p><b className="num">{route.data.km.toFixed(1)} km, {duration(route.data.minutes)}</b><span className="block text-sm text-mist">{route.data.source}</span></p>}</div>
          </section>
        )}

        <section className="mt-8 border-t border-line pt-6">
          <h3>Around here</h3>
          <div className="mt-3 flex flex-wrap gap-2">{KINDS.map(([k, l]) => <button key={k} className="choice" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
          <div className="mt-4">
            {kind === 'sight' && p.landmarks.filter((l) => l.slug !== p.id).map((l) => <button key={l.id} className="flex w-full justify-between border-b border-line py-2.5 text-left hover:text-sea" onClick={() => setPicked(l.id)}>{l.name}<span className="text-sm text-mist">landmark</span></button>)}
            {near.loading ? <div className="py-3"><Loading>Looking around</Loading></div> : near.error ? <div className="py-3"><Notice error={near.error} retry={near.reload} /></div>
              : near.data?.places.length ? near.data.places.slice(0, 14).map((x) => <button key={x.id} className="flex w-full justify-between gap-4 border-b border-line py-2.5 text-left hover:text-sea" onClick={() => setPicked(x.id)}><span>{x.name}</span><span className="shrink-0 text-sm text-mist">{(x.cuisine ?? x.category ?? '').split(',')[0]}</span></button>) : <p className="py-3 text-mist">Nothing is mapped nearby in this category.</p>}
          </div>
          {kind === 'hotel' && <p className="mt-3 text-sm text-mist">Locations only. The Hotels page links to live prices for your dates.</p>}
        </section>

        {p.kind === 'city' && <section className="mt-10 space-y-8 border-t border-line pt-6"><Guide type="city" id={p.id} compact /><div><h3 className="mb-3">Weather</h3><Weather {...p.at} place={p.name} /></div></section>}
        {!p.tilesKey && <p className="mt-10 text-sm text-mist">3D here is real terrain with OpenStreetMap building heights, so detail varies by place.</p>}
      </aside>
    </div>
  )
}
