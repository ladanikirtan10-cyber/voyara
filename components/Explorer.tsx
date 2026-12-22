'use client'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAbout } from '@/lib/about'
import { AERIAL } from '@/lib/aerial'
import { api, ApiError, day, duration, money, useApi } from '@/lib/client'
import { envsOf, type Tag } from '@/lib/environments'
import { mapsLink } from '@/lib/links'
import type { PhotorealKey } from '@/lib/photoreal'
import { radiusFor, type ThemeId, THEMES, themesFor } from '@/lib/themes'
import type { Landmark } from '@/lib/landmarks'
import type { Trip } from '@/lib/trips'
import type { LatLng, Place } from '@/lib/types'
import Chat from './Chat'
import { Guide, Weather, wx } from './Guide'
import { Icon, type IconName } from './Icon'
import type { Pin } from './MapView'
import Story from './Story'
import { Loading, Notice, SaveButton, type TripRow, tripsNear } from './ui'

const MapView = dynamic(() => import('./MapView'), { ssr: false })
const Photoreal = dynamic(() => import('./Photoreal'), { ssr: false })
type Kind = Place['kind'] | ThemeId
const KINDS: [Kind, string][] = [['sight', 'Attractions'], ['restaurant', 'Restaurants']]
type Tab = 'overview' | 'activities' | 'stays' | 'itinerary' | 'companion' | 'place'
const TABS: [Tab, string, IconName][] = [['overview', 'Overview', 'compass'], ['activities', 'Activities', 'camera'], ['stays', 'Stays', 'bed'], ['itinerary', 'Itinerary', 'route'], ['companion', 'Companion', 'spark']]
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const km = (a: LatLng, b: LatLng) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r); return Math.hypot(x, (b.lat - a.lat) * r) * 6371 }
const far = (d: number) => (d < 1 ? `${Math.round(d * 100) * 10} m` : `${d.toFixed(d < 10 ? 1 : 0)} km`)
const MODES = [['drive', 'Drive'], ['walk', 'Walk'], ['transit', 'Transit']] as const

export function AddToTrip({ place, cityId }: { place: Place; cityId?: number }) {
  const { data } = useApi<{ trips: TripRow[] }>('/api/trips')
  const [trip, setTrip] = useState('')
  const [state, setState] = useState<{ busy?: boolean; msg?: string; error?: Error; hotel?: string }>({})
  const mine = data ? tripsNear(data.trips, place) : [], id = trip || mine[0]?.id || ''
  const hotel = place.kind === 'hotel', listed = place.id.startsWith('lm:')
  if (data && !mine.length) return <div className="space-y-2">{data.trips.length > 0 && <p className="text-sm text-mist">None of your trips comes near here.</p>}<Link className="btn w-full" href={`/plan?${listed ? `include=${encodeURIComponent(place.id)}&` : ''}${cityId ? `city=${cityId}` : ''}`}>{listed ? `Start a trip with ${place.name}` : 'Plan a trip here first'}</Link></div>
  const add = async () => {
    setState({ busy: true })
    try {
      if (hotel) {
        // The same action as the Hotels page, on whichever stop of the trip is closest.
        const t = await api<Trip>(`/api/trips/${id}`), stop = t.stops.map((x, i) => ({ i, d: km(x, place), name: x.name })).sort((a, b) => a.d - b.d)[0]
        await api(`/api/trips/${id}`, { type: 'chooseStay', stop: stop.i, place: { ...place, website: place.website || undefined }, perNight: null })
        return setState({ msg: `${place.name} is now your stay in ${stop.name}. Enter its nightly rate on the itinerary and the budget will count it.` })
      }
      const t = await api<Trip>(`/api/trips/${id}`, { type: 'addPlace', place: { ...place, website: place.website || undefined } })
      setState({ msg: t.unscheduled.includes(place.name) ? 'Added, but no day has room for it yet. Add a day or remove something.' : `Added to ${t.title}.` })
      const h = Object.values(t.selections.hotels ?? {}).find((x) => x.lat != null)
      if (h) api('/api/route', { mode: 'drive', points: [{ lat: h.lat, lng: h.lng }, { lat: place.lat, lng: place.lng }] }).then((r) => setState((s) => ({ ...s, hotel: `${duration(r.minutes)} by car (${r.km.toFixed(1)} km) from ${h.name}` })), () => {})
    } catch (e) { setState({ error: e as Error }) }
  }
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <select aria-label="Trip" className="input" value={id} onChange={(e) => setTrip(e.target.value)}>{mine.map((t) => <option key={t.id} value={t.id}>{t.title}, {day(t.startDate, { day: 'numeric', month: 'short' })}</option>)}</select>
        <button className="btn" disabled={!id || state.busy} onClick={add}>{state.busy ? 'Saving' : hotel ? 'Stay here' : 'Add to trip'}</button>
      </div>
      {state.msg && <p role="status" className="text-sm">{state.msg} <Link className="link" href={`/trips/${id}`}>Open itinerary</Link></p>}
      {state.hotel && <p className="text-sm text-mist">{state.hotel}</p>}
      {state.error && <Notice error={state.error} />}
    </div>
  )
}

/** Puts a whole route from the map onto a trip in one step. */
function RouteToTrip({ places, trips }: { places: Place[]; trips: TripRow[] }) {
  const fit = places.filter((x) => !x.viewOnly && x.kind !== 'hotel'), mine = fit.length ? tripsNear(trips, fit[0]) : []
  const [trip, setTrip] = useState(''), [s, set] = useState<{ busy?: boolean; msg?: string; error?: Error }>({})
  const id = trip || mine[0]?.id || ''
  if (!mine.length) return null
  const add = async () => { set({ busy: true }); try { const t = await api<Trip>(`/api/trips/${id}`, { type: 'addPlaces', places: fit.map((x) => ({ ...x, website: x.website || undefined })) }), left = fit.filter((x) => t.unscheduled.includes(x.name)); set({ msg: left.length ? `Added. No day has room yet for ${left.map((x) => x.name).join(', ')}.` : 'Added to your itinerary.' }) } catch (e) { set({ error: e as Error }) } }
  return <div className="mt-5 space-y-2"><div className="flex gap-2"><select aria-label="Trip" className="input" value={id} onChange={(e) => setTrip(e.target.value)}>{mine.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select><button className="btn shrink-0" disabled={s.busy} onClick={add}>{s.busy ? 'Saving' : `Add ${fit.length > 1 ? `all ${fit.length}` : 'it'} to trip`}</button></div>{s.msg && <p role="status" className="text-sm">{s.msg} <Link className="link" href={`/trips/${id}`}>Open itinerary</Link></p>}{s.error && <Notice error={s.error} />}</div>
}

function NearbyList({ at, kind, title, skip, onPick }: { at: LatLng; kind: 'sight' | 'hotel'; title: string; skip: string; onPick: (p: Place) => void }) {
  const { data, error, loading, reload } = useApi<{ places: Place[] }>(`/api/nearby?lat=${at.lat}&lng=${at.lng}&kind=${kind}&radius=${kind === 'hotel' ? 6000 : 4000}`)
  const list = data?.places.filter((x) => x.name !== skip).map((x) => ({ x, d: km(at, x) })).filter((y) => y.d > 0.03).slice(0, 5) ?? []
  return (
    <div><h3>{title}</h3>
      {loading ? <Loading>Looking nearby</Loading> : error ? <Notice error={error} retry={reload} /> : list.length ? <ul className="mt-1">{list.map(({ x, d }) => <li key={x.id}><button className="flex w-full justify-between gap-4 border-b border-line py-2 text-left hover:text-sea" onClick={() => onPick(x)}><span>{x.name}</span><span className="num shrink-0 text-sm text-mist">{far(d)}</span></button></li>)}</ul> : <p className="mt-1 text-mist">None mapped within {kind === 'hotel' ? 6 : 4} km.</p>}
    </div>
  )
}

function Photos({ photos }: { photos: { url: string; page: string; title: string; artist: string; license: string }[] }) {
  const [failed, setFailed] = useState<string[]>([])
  const shown = photos.filter((p) => !failed.includes(p.url))
  if (!shown.length) return <p className="text-sm text-mist">The photos did not load. <a className="link" href={photos[0].page} target="_blank" rel="noreferrer">See them on Wikimedia Commons</a></p>
  return (
    <div className="-mx-6 flex snap-x gap-2 overflow-x-auto px-6" tabIndex={0} aria-label="Photographs">
      {shown.map((p) => (
        <figure key={p.url} className="w-72 shrink-0 snap-start">
          <img loading="lazy" src={p.url} alt={p.title} onError={() => setFailed((f) => [...f, p.url])} className="h-48 w-full rounded-[14px] object-cover" />
          <figcaption className="mt-1 line-clamp-2 text-xs text-mist"><a href={p.page} target="_blank" rel="noreferrer" className="underline">{p.artist}, {p.license}</a></figcaption>
        </figure>
      ))}
    </div>
  )
}

/** Everything a source says about a place: photographs and article first, then the facts of a visit. */
function PlaceInfo({ x, mark }: { x: Place; mark?: Landmark }) {
  const { data, error, loading, reload } = useAbout(x)
  // Our own landmark list has no hours or fees, so those come from the same place on the map.
  const osm = useApi<{ places: Place[] }>(mark ? `/api/nearby?lat=${x.lat}&lng=${x.lng}&kind=sight&radius=300` : null)
  const match = osm.data?.places.find((p) => p.openingHours || p.fee || p.website)
  const same = !mark ? x : match && (match.name.toLowerCase().includes(x.name.toLowerCase().slice(0, 8)) || x.name.toLowerCase().includes(match.name.toLowerCase().slice(0, 8))) ? match : undefined
  const a = data?.article, sight = x.kind === 'sight'
  const history = a && Object.entries(a.sections).find(([k]) => /^(history|origin|construction|background|geology|formation)/i.test(k))
  const site = same?.website && /^https?:/.test(same.website) ? same.website : undefined
  return (
    <div className="space-y-7">
      {loading && <Loading>Opening the article</Loading>}
      {error && <Notice error={error} retry={reload} />}
      {!!data?.photos.length && <Photos key={x.id} photos={data.photos} />}
      {a && <div><p className="prose-text">{a.intro.split('\n').slice(0, 2).join('\n\n')}</p>{history && history[1].length > 40 && <details className="mt-4"><summary className="link">Read its history</summary><p className="prose-text mt-3">{history[1].slice(0, 2400)}</p></details>}<p className="mt-3 text-sm text-mist">From <a className="link" href={a.url} target="_blank" rel="noreferrer">{a.source}</a></p></div>}
      <dl className="grid grid-cols-[8rem_1fr] gap-y-3 border-t border-line pt-5">
        <dt className="text-mist">Location</dt><dd className="num"><a className="link" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${x.lat}&mlon=${x.lng}#map=16/${x.lat}/${x.lng}`}>{x.lat.toFixed(4)}, {x.lng.toFixed(4)}</a></dd>
        {sight && (x.visitMinutes || x.viewOnly) && <><dt className="text-mist">Time needed</dt><dd>{x.visitMinutes ? <>About {duration(x.visitMinutes)} <span className="text-sm text-amber">our planning estimate</span></> : mark ? 'A trek of several days' : 'Not a visit by itself'}</dd></>}
        <dt className="text-mist">Hours</dt><dd>{osm.loading ? 'Checking' : same?.openingHours ?? 'Not published in our sources'}</dd>
        {sight && <><dt className="text-mist">Entry fee</dt><dd>{osm.loading ? 'Checking' : same?.fee ?? 'Not published in our sources'}</dd></>}
        <dt className="text-mist">Check first</dt><dd className="truncate">{site ? <a className="link" href={site} target="_blank" rel="noreferrer">Official site</a> : <a className="link" target="_blank" rel="noreferrer" href={`https://www.google.com/search?q=${encodeURIComponent(`${x.name} official site${sight ? ' tickets opening hours' : ''}`)}`}>Find the official site</a>}</dd>
        {!mark && <><dt className="text-mist">Source</dt><dd>{x.source}</dd></>}
      </dl>
      {mark && same && <p className="text-sm text-mist">Hours and fee from OpenStreetMap contributors.</p>}
    </div>
  )
}

export type ExplorerProps = {
  kind: 'city' | 'landmark' | 'destination'; id: string; name: string; cityId?: number; cityName: string; country: { code: string; name: string }; at: LatLng
  zoom: number; pitch: number; bearing?: number; range: number; arrive: boolean; landmarks: Landmark[]; photoreal?: PhotorealKey
  tags?: Tag[] // characteristics from our destination list; measured from map data when absent
  category?: string
  what?: string // "Village, Upper Austria, Austria"
  wide?: boolean; reach?: number // too large to stay in one place; metres to look for places
  view?: string // the real spot a wide destination opens over
}
export default function Explorer(p: ExplorerProps) {
  const [doing, setDoing] = useState<Kind>('sight')
  const [tab, setTab] = useState<Tab | null>(p.kind === 'landmark' ? 'place' : null)
  const [story, setStory] = useState<number | null>(null)
  const kind: Kind = tab === 'stays' ? 'hotel' : doing
  const [picked, setPicked] = useState<string | null>(p.kind === 'landmark' ? `lm:${p.id}` : null)
  const [photo, setPhoto] = useState(!!p.photoreal)
  const [tour, setTour] = useState<string[]>([])
  const [mode, setMode] = useState<'drive' | 'walk' | 'transit'>('drive')
  const [route, setRoute] = useState<{ data?: any; error?: ApiError; loading?: boolean }>({})
  const trips = useApi<{ trips: TripRow[] }>(tab === 'companion' || tab === 'itinerary' ? '/api/trips' : null)
  const sky = useApi(`/api/weather?lat=${p.at.lat}&lng=${p.at.lng}`)
  const measured = useApi<{ tags: Tag[] }>(p.tags ? null : `/api/environment?lat=${p.at.lat.toFixed(3)}&lng=${p.at.lng.toFixed(3)}${p.category ? `&category=${p.category}` : ''}`)
  const tags = p.tags ?? measured.data?.tags
  const envs = useMemo(() => (tags ? envsOf(tags) : []), [tags])
  const kinds: [Kind, string][] = [...KINDS, ...themesFor(envs).map((t) => [t, THEMES[t].label] as [Kind, string])]

  // Places are looked up around `area`, which follows the traveller when they ask for it.
  const towns = useApi<{ stops: { cityId: number; name: string }[] }>(p.wide || p.kind === 'destination' ? `/api/bases?type=${p.kind === 'destination' ? 'destination' : 'place'}&id=${encodeURIComponent(p.id)}&nights=12` : null)
  const aerial = AERIAL[p.country.code]
  const base = p.reach ?? (p.kind === 'landmark' ? 1500 : p.kind === 'city' ? 5000 : 12000)
  const [area, setArea] = useState<{ at: LatLng; radius: number }>({ at: p.at, radius: base })
  const [seen, setSeen] = useState<{ at: LatLng; km: number }>()
  const onMove = useCallback((at: LatLng, wide: number) => setSeen((s) => (s && km(s.at, at) < 0.05 && Math.abs(s.km - wide) < 0.5 ? s : { at, km: wide })), [])
  const radius = Math.min(25000, Math.round(radiusFor(kind, area.radius)))
  const moved = seen && km(seen.at, area.at) * 1000 > Math.max(700, radius * 0.45)
  const near = useApi<{ places: Place[] }>(`/api/nearby?lat=${area.at.lat.toFixed(4)}&lng=${area.at.lng.toFixed(4)}&kind=${kind}&radius=${radius}`)
  const places: Place[] = useMemo(() => [...p.landmarks, ...(near.data?.places ?? []).filter((x) => !p.landmarks.some((l) => l.name.toLowerCase() === x.name.toLowerCase() || (x.kind === 'sight' && !x.viewOnly && km(l, x) < 0.1)))], [p.landmarks, near.data])
  const around = places.slice(p.landmarks.length)
  const byId = useMemo(() => new Map(places.map((x) => [x.id, x])), [places])
  const [kept, setKept] = useState(new Map<string, Place>()) // picked places and route stops survive switching category
  const get = (id: string) => byId.get(id) ?? kept.get(id)
  const keep = (x: Place) => setKept((m) => (m.has(x.id) ? m : new Map(m).set(x.id, x)))
  const panel = useRef<HTMLDivElement>(null)
  const open = (t: Tab | null) => { setTab(t); setStory(null); panel.current?.scrollTo(0, 0) }
  const pick = (x: Place) => { keep(x); setPicked(x.id); open('place') }
  const pins: Pin[] = useMemo(() => {
    const all = new Map<string, Place>([...[...kept].filter(([id]) => tour.includes(id) || id === picked), ...byId])
    return [...all.values()].map((x) => ({ id: x.id, name: x.name, lat: x.lat, lng: x.lng, kind: x.kind, n: tour.indexOf(x.id) + 1 || undefined, range: (x as Landmark).range, named: x.id.startsWith('lm:') }))
  }, [byId, kept, tour, picked])

  useEffect(() => {
    const pts = tour.map((id) => kept.get(id)!).filter(Boolean)
    if (pts.length < 2) return setRoute({})
    let live = true
    setRoute({ loading: true })
    api('/api/route', { mode, points: pts.map(({ lat, lng }) => ({ lat, lng })) }).then((data) => live && setRoute({ data }), (error) => live && setRoute({ error }))
    return () => { live = false }
  }, [tour, mode, kept])
  const toggle = (x: Place) => { keep(x); setTour((t) => (t.includes(x.id) ? t.filter((y) => y !== x.id) : t.length < 12 ? [...t, x.id] : t)) }
  const sel = picked ? get(picked) : undefined
  const mark = sel && p.landmarks.find((l) => l.id === sel.id)

  // The flight visits the landmarks we know best; elsewhere, the first named sights around.
  const stops = useMemo(() => { const own = p.landmarks.filter((l) => !l.viewOnly); return (own.length > 1 ? own : [...p.landmarks, ...(near.data?.places ?? []).filter((x) => x.kind === 'sight' && !x.viewOnly)]).slice(0, 7) }, [p.landmarks, near.data])
  const flight = useRef<Place[]>([])
  const go = (i: number) => { const x = flight.current[i]; if (!x) return; keep(x); setPicked(x.id); setStory(i); setTab(null) }

  const [phone, setPhone] = useState(false)
  useEffect(() => { const m = matchMedia('(max-width: 767px)'), f = () => setPhone(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  const inset = useMemo(() => (phone ? { bottom: tab ? Math.round(innerHeight * 0.52) : 0, lift: story != null ? 120 : 0 } : { right: tab ? 432 : 0 }), [phone, tab, story])
  const now = sky.data?.forecast?.value.now, best: number[] | undefined = sky.data?.season?.value.best
  const plan = p.wide || p.kind === 'destination' ? `/plan?from=${encodeURIComponent(`${p.kind === 'destination' ? 'destination' : 'place'}~${p.id}~${p.name}`)}` : `/plan?city=${p.cityId}`
  const here = trips.data && tripsNear(trips.data.trips, p.at)[0] // the companion works on the trip that comes here, not on whichever is newest
  const heading = { overview: p.name, activities: 'Things to do', stays: 'Where to stay', itinerary: 'Your route', companion: 'Companion', place: sel?.name ?? p.name }
  const row = 'flex w-full justify-between gap-4 border-b border-line py-2.5 text-left hover:text-sea'

  return (
    <div className="relative h-dvh min-h-[34rem] overflow-hidden" style={{ '--cover': tab ? '27rem' : '0px', '--floor': phone && !tab ? '5.4rem' : '0px' } as React.CSSProperties}>
      {photo && p.photoreal ? <Photoreal access={p.photoreal} {...(mark ? { lat: mark.lat, lng: mark.lng, range: mark.range } : { ...p.at, range: p.range })} className="absolute! inset-0" />
        : <MapView className="absolute! inset-0" inset={inset} center={p.at} zoom={p.zoom} pitch={p.pitch} bearing={p.bearing ?? -20} env={envs[0]} country={p.country.code} onMove={onMove} arrive={p.arrive} pins={pins} selected={picked} onSelect={(id) => { const x = get(id); if (x) pick(x) }} line={route.data?.line} />}
      {p.arrive && <div aria-hidden className="cloud lifting pointer-events-none absolute inset-0 z-30" />}

      {/* The title rests on a bank of cloud rather than a box, so the landscape runs on behind it. */}
      <header className={`pointer-events-none absolute left-0 top-0 z-10 w-full bg-[radial-gradient(96%_96%_at_0%_0%,#fff_0%,#fff_48%,rgb(255_255_255/.93)_66%,rgb(255_255_255/.74)_77%,rgb(255_255_255/.32)_90%,transparent_100%)] px-5 pb-32 pt-22 md:w-[min(54rem,78%)] md:px-10 md:pb-40 md:pt-28 ${story != null ? 'hidden' : tab ? 'max-lg:hidden' : ''}`}>
        <p className="pointer-events-auto w-fit font-semibold"><Link className="link" href={`/country/${p.country.code}`}>{p.country.name}</Link>{p.kind === 'landmark' && p.cityId && <>, <Link className="link" href={`/city/${p.cityId}`}>{p.cityName}</Link></>}</p>
        <h1 className="mt-1.5 max-w-[12ch] text-[clamp(2.7rem,6.4vw,5.8rem)]!">{p.name}</h1>
        <p className="mt-3 text-ink/85">{tags ? tags.join(', ') : measured.error ? '' : 'Reading the landscape'}</p>
        <p className="mt-1 max-w-[24rem] text-sm text-ink/85">{now && <><b className="num text-base">{Math.round(now.temp)}°</b> now, {wx(now.code).toLowerCase()}. </>}{best && <>Best in {best.slice(0, 3).map((m) => MONTHS[m - 1]).join(', ')}.</>}</p>
        <div className="pointer-events-auto mt-5 flex w-fit flex-wrap gap-2">
          {p.kind !== 'landmark' && p.cityId && <Link className="btn " href={plan}>Plan a trip here<Icon name="arrow" className="size-4" /></Link>}
          {stops.length > 1 && story == null && !photo && <button className="btn btn-quiet " onClick={() => { flight.current = stops; go(0) }}><Icon name="play" className="size-4" />Fly the highlights</button>}
          {p.photoreal && <button className="btn btn-quiet " onClick={() => setPhoto(!photo)}>{photo ? 'Show map with places' : 'Show photorealistic 3D'}</button>}
        </div>
      </header>

      {moved && !photo && story == null && <button className="btn btn-small absolute bottom-23 left-1/2 z-10 -translate-x-1/2 shadow-(--shadow-lift) md:bottom-26 md:left-[calc((100%-var(--cover))/2)]" onClick={() => { setArea({ at: seen.at, radius: Math.min(25000, Math.max(1500, (seen.km / 2) * 1000)) }); if (tab !== 'stays' && tab !== 'activities') open('activities') }}><Icon name="search" className="size-4" />Find places in this area</button>}
      {story != null && <Story stops={flight.current} at={story} onGo={go} onMore={() => open('place')} onClose={() => { setStory(null); setPicked(null) }} />}

      <nav aria-label={`Explore ${p.name}`} className="float absolute inset-x-3 bottom-3 z-20 flex justify-between rounded-full! p-1.5 md:inset-x-auto md:bottom-8 md:left-[calc((100%-var(--cover))/2)] md:max-w-[calc(100%-var(--cover)-0.75rem)] md:-translate-x-1/2 md:gap-1">
        {TABS.map(([t, l, i]) => <button key={t} aria-expanded={tab === t} className={`flex min-h-13 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[0.69rem] font-semibold text-mist transition-colors hover:text-sea aria-expanded:bg-tint aria-expanded:text-sea ${tab ? 'xl:min-h-11 xl:flex-row xl:gap-2 xl:px-4 xl:text-[0.9rem]' : 'md:min-h-11 md:flex-row md:gap-2 md:px-4 md:text-[0.9rem]'}`} onClick={() => open(tab === t ? null : t)}><Icon name={i} className="size-4.5" />{l}{t === 'itinerary' && tour.length > 0 && <span className="num sr-only md:not-sr-only">({tour.length})</span>}</button>)}
      </nav>

      {tab && <aside aria-label={heading[tab]} className="float absolute inset-x-3 bottom-21 z-20 flex h-[52dvh] flex-col overflow-hidden md:inset-x-auto md:bottom-6 md:right-5 md:top-24 md:h-auto md:w-[26rem]">
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div><h2 className="text-[2rem]!">{heading[tab]}</h2>{tab === 'place' && sel && !(p.kind === 'landmark' && mark?.slug === p.id) && <p className="text-sm text-mist">{[sel.what ?? sel.cuisine ?? sel.category ?? sel.kind, sel.elevation && `${sel.elevation.toLocaleString('en')} m`].filter(Boolean).join(', ')}</p>}</div>
          <button className="-mr-2 grid size-10 shrink-0 place-items-center rounded-full hover:bg-tint" aria-label="Close panel" onClick={() => { open(null); if (tab === 'place' && picked !== `lm:${p.id}`) setPicked(null) }}><Icon name="close" /></button>
        </div>
        <div ref={panel} className={`min-h-0 flex-1 px-6 py-5 ${tab === 'companion' ? 'flex flex-col' : 'overflow-y-auto'}`}>
          {tab === 'overview' && <div className="space-y-8">
            <div className="flex flex-wrap gap-2">
              <SaveButton className="btn-small" id={`${p.kind}:${p.id}`} name={p.name} href={p.kind === 'city' ? `/city/${p.id}` : p.kind === 'destination' ? `/destination/${p.id}` : `/explore/${p.id}`} />
              {p.cityId && !p.wide && <Link className="btn btn-quiet btn-small" href={`/hotels?city=${p.cityId}`}>Hotels in {p.cityName}</Link>}
              <a className="btn btn-quiet btn-small" target="_blank" rel="noreferrer" href={`https://earth.google.com/web/@${p.at.lat},${p.at.lng},0a,${Math.round(p.range)}d,35y,20h,60t,0r`}>Open in Google Earth</a>
            </div>
            {(p.what || p.view) && <p className="text-sm text-mist">{p.what && <>{p.what}. <span className="num">{p.at.lat.toFixed(4)}, {p.at.lng.toFixed(4)}</span>. </>}{p.view && `The view opens over ${p.view}.`}</p>}
            {p.kind !== 'landmark' ? <Guide type={p.kind} id={p.id} compact /> : mark && <button className="link" onClick={() => open('place')}>Read about {p.name}</button>}
            {!!towns.data?.stops.length && <section><h3>Towns to stay in</h3><div className="mt-3 flex flex-wrap gap-2">{towns.data.stops.map((s) => <Link key={s.cityId} className="choice inline-flex items-center" href={`/city/${s.cityId}`}>{s.name}</Link>)}</div></section>}
            <section><h3 className="mb-3">Weather</h3><Weather lat={p.at.lat} lng={p.at.lng} place={p.view ?? p.name} /></section>
            {!p.photoreal && <p className="border-t border-line pt-5 text-sm text-mist">Terrain, imagery and building heights are real map data, at true scale. {aerial ? `Close up, the ground is ${p.country.name}'s own aerial photography, with ${aerial.detail} detail.` : 'Satellite detail is about 10 metres here, because no free aerial survey covers this country.'} {aerial && !aerial.solid ? 'Buildings are see-through shapes at their mapped heights.' : 'Buildings are plain shapes at their mapped heights.'} For photographed buildings, open the same view in Google Earth.</p>}
          </div>}

          {(tab === 'activities' || tab === 'stays') && <>
            {tab === 'activities' && <div className="mb-4 flex flex-wrap gap-2">{kinds.map(([k, l]) => <button key={k} className="choice" aria-pressed={doing === k} onClick={() => setDoing(k)}>{l}</button>)}</div>}
            {tab === 'stays' && <p className="mb-3 text-sm text-mist">Real places from the map, without prices. {p.cityId && !p.wide && <><Link className="link" href={`/hotels?city=${p.cityId}`}>Look up live prices for your dates</Link>.</>}</p>}
            {kind === 'sight' && p.landmarks.filter((l) => l.slug !== p.id).map((l) => <button key={l.id} className={row} onClick={() => pick(l)}><span className="font-semibold">{l.name}</span><span className="text-sm text-mist">landmark</span></button>)}
            {near.loading ? <div className="py-3"><Loading>Looking around</Loading></div> : near.error ? <div className="py-3"><Notice error={near.error} retry={near.reload} /></div>
              : around.length ? around.slice(0, 20).map((x) => <button key={x.id} className={row} onClick={() => pick(x)}><span>{x.name}</span><span className="num shrink-0 text-sm text-mist">{x.elevation ? `${x.elevation.toLocaleString('en')} m` : (x.cuisine ?? (kind === 'sight' ? x.category : undefined) ?? far(km(area.at, x))).split(',')[0]}</span></button>) : (kind !== 'sight' || !p.landmarks.length) && <p className="py-3 text-mist">Nothing is mapped within {Math.round(radius / 1000)} km. Move the map and choose Find places in this area.</p>}
          </>}

          {tab === 'itinerary' && <div className="space-y-8">
            {tour.length ? <section>
              <ol className="space-y-1">{tour.map((id, i) => <li key={id} className="flex items-baseline gap-3 py-1"><b className="num text-sea">{i + 1}</b><span className="flex-1">{get(id)?.name}{route.data?.legs[i - 1] && <span className="block text-sm text-mist">{route.data.legs[i - 1].km.toFixed(1)} km, {duration(route.data.legs[i - 1].minutes)} from the previous stop</span>}</span><button className="link text-sm" aria-label={`Remove ${get(id)?.name}`} onClick={() => setTour(tour.filter((x) => x !== id))}>Remove</button></li>)}</ol>
              <div className="mt-4 flex gap-2">{MODES.map(([m, l]) => <button key={m} className="choice" aria-pressed={mode === m} onClick={() => setMode(m)}>{l}</button>)}</div>
              <div className="mt-3">{tour.length < 2 ? <p className="text-sm text-mist">Add a second place to draw the route.</p> : route.loading ? <Loading>Finding the way</Loading> : route.error?.code === 'no_timetables' ? <div><p>Timetables are not available inside Voyara. Open each leg in Google Maps:</p><ul className="mt-2">{tour.slice(1).map((id, i) => <li key={id}><a className="link inline-block py-1" target="_blank" rel="noreferrer" href={mapsLink([kept.get(tour[i])!, kept.get(id)!], 'transit')}>{get(tour[i])?.name} to {get(id)?.name}</a></li>)}</ul></div> : route.error ? <Notice error={route.error} /> : route.data && <p><b className="num">{route.data.km.toFixed(1)} km, {duration(route.data.minutes)}</b><span className="block text-sm text-mist">{route.data.source}</span></p>}</div>
              {trips.data && <RouteToTrip key={tour.join()} places={tour.map((id) => get(id)!).filter(Boolean)} trips={trips.data.trips} />}
            </section> : <p className="text-mist">Choose places on the map and add them to a route here. Voyara draws the way between them and adds up the distance.</p>}
            <section className="border-t border-line pt-6"><h3>Your trips</h3>
              {trips.loading ? <Loading /> : trips.error ? <Notice error={trips.error} retry={trips.reload} /> : trips.data?.trips.length ? <ul>{trips.data.trips.slice(0, 4).map((t) => <li key={t.id}><Link className={row} href={`/trips/${t.id}`}><span>{t.title}<span className="block text-sm text-mist">{day(t.startDate, { day: 'numeric', month: 'short', year: 'numeric' })}, {t.days} days</span></span>{t.total && <span className="num text-sm">{money(+t.total, t.currency)}</span>}</Link></li>)}</ul> : <p className="mt-1 text-mist">None yet.</p>}
              {p.cityId && <Link className="btn btn-quiet mt-5" href={plan}>Plan a trip here</Link>}</section>
          </div>}

          {tab === 'companion' && (trips.data ? <>{here && <p className="border-b border-line pb-3 text-sm text-mist">Changing <Link className="link" href={`/trips/${here.id}`}>{here.title}</Link></p>}<div className="min-h-0 flex-1"><Chat key={here?.id} tripId={here?.id} onChange={trips.reload} /></div></> : trips.error ? <Notice error={trips.error} retry={trips.reload} /> : <Loading />)}

          {tab === 'place' && (sel ? <div className="space-y-5">
            {sel.viewOnly ? <p className="text-sm text-mist">{mark ? 'Reached by a trek of several days, so it cannot be added as a day visit.' : 'Shown to help you find your way. It is not a visit the itinerary can schedule.'}</p> : <AddToTrip key={`add:${sel.id}`} place={sel} cityId={p.cityId} />}
            <div className="flex gap-2"><button className="btn btn-quiet btn-small flex-1" onClick={() => toggle(sel)}><Icon name="route" className="size-4" />{tour.includes(sel.id) ? 'Remove from route' : 'Add to route'}</button><a className="btn btn-quiet btn-small flex-1" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${sel.lat},${sel.lng}`}><Icon name="pin" className="size-4" />Directions</a></div>
            <PlaceInfo key={`info:${sel.id}`} x={sel} mark={mark} />
            {sel.kind === 'sight' && <div key={`near:${sel.id}`} className="space-y-6 border-t border-line pt-5"><NearbyList at={sel} kind="sight" title="Nearby attractions" skip={sel.name} onPick={pick} /><NearbyList at={sel} kind="hotel" title="Nearby hotels" skip={sel.name} onPick={pick} /></div>}
          </div> : <p className="text-mist">Choose a place on the map to read about it.</p>)}
        </div>
      </aside>}
    </div>
  )
}
