'use client'
import { AnimatePresence, motion } from 'framer-motion'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useApi } from '@/lib/client'
import type { CountryRef, Focus, Marker } from './Globe'
import { Icon, type IconName } from './Icon'
import { type Hit, Loading, Notice, PlaceSearch } from './ui'

const Globe = dynamic(() => import('./Globe'), { ssr: false, loading: () => <div className="absolute inset-0 grid place-items-center md:pl-[45%]"><p role="status" className="animate-pulse text-mist">Bringing the Earth into view</p></div> })
export type HomePlace = Marker & { country: string; where: string; href: string; shows?: string }

// Height above the surface that frames a country, from its area.
const heightFor = (area: number) => Math.min(2.4, Math.max(1.42, 1.3 + Math.sqrt(area) / 3400))
const WAYS: [IconName, string, string][] = [['plane', 'Flights', '/flights'], ['bed', 'Stays', '/hotels'], ['route', 'Plan a trip', '/plan'], ['compass', 'Destinations', '/discover']]

/** A photograph for the listed destinations, a name for single landmarks. */
function Preview({ m }: { m: HomePlace }) {
  if (!m.photo) return <div className="float px-4 py-2.5 text-left"><p className="font-place text-xl leading-tight">{m.name}</p><p className="text-sm text-mist">{m.detail}</p></div>
  return (
    <div className="float overflow-hidden p-1.5 text-left">
      <img src={m.photo} alt={m.shows} className="aspect-4/3 w-full rounded-[14px] object-cover" />
      <div className="flex items-center justify-between gap-2 px-2 pb-1 pt-1.5"><span className="min-w-0"><span className="block truncate font-place text-xl leading-tight">{m.name}</span>{m.where !== m.name && <span className="block truncate text-xs text-mist">{m.where}</span>}</span><Icon name="arrow" className="size-4 text-ocean" /></div>
    </div>
  )
}

export default function Home({ places, initial }: { places: HomePlace[]; initial: CountryRef | null }) {
  const router = useRouter()
  const [sel, setSel] = useState<CountryRef | null>(initial)
  const [focus, setFocus] = useState<Focus | null>(initial && { ...initial, distance: heightFor(initial.area), key: 'init' })
  const [leaving, setLeaving] = useState(false)
  const [landed, setLanded] = useState<HomePlace | 'spinning' | null>(null)
  const been = useRef<string[]>([])
  const info = useApi(sel ? `/api/country/${sel.code}` : null)
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places])

  const openCountry = useCallback((c: CountryRef) => {
    setLanded(null); setSel(c); setFocus({ lat: c.lat, lng: c.lng, distance: heightFor(c.area), key: `${c.code}${Date.now()}` })
    history.replaceState(null, '', `/?c=${c.code}`)
  }, [])
  const descend = useCallback((to: { lat: number; lng: number }, href: string) => {
    router.prefetch(href)
    // The map page opens at this same point and altitude and continues the descent.
    setLeaving(true)
    setFocus({ lat: to.lat, lng: to.lng, distance: 1.22, key: href + Date.now(), onArrive: () => router.push(`${href}?arrive=1`) })
  }, [router])
  const close = () => { setSel(null); setFocus(sel && { lat: sel.lat, lng: sel.lng, distance: 2.72, key: 'out' + Date.now() }); history.replaceState(null, '', '/') }

  // Send the globe round and see where it stops. Every listed destination comes up once before any repeats.
  const spin = () => {
    const all = places.filter((p) => p.photo)
    let left = all.filter((p) => !been.current.includes(p.id))
    if (!left.length) { left = all; been.current = [] }
    const to = left[Math.floor(Math.random() * left.length)]
    been.current.push(to.id)
    setLanded('spinning')
    setFocus({ lat: to.lat, lng: to.lng, distance: innerWidth < 768 ? 3.6 : 2.35, spin: true, key: `spin${Date.now()}`, onArrive: () => setLanded(to) })
  }
  const onHit = (h: Hit) => {
    if (h.type === 'country') fetch('/data/countries.json').then((r) => r.json()).then((cs: any[]) => { const c = cs.find((x) => x[1] === h.id); if (c) openCountry({ code: c[1], name: c[2], lat: c[3], lng: c[4], area: c[5] }); else router.push(h.href) })
    else descend(h, h.href)
  }
  const shown = useMemo(() => (sel ? places.filter((m) => m.country === sel.code) : places), [places, sel])
  const raise = landed === 'spinning' ? 'none' : landed?.id ?? (sel ? 'none' : null)

  return (
    <div className="sky relative h-dvh min-h-[40rem] overflow-hidden">
      <Globe markers={shown} focus={focus} selected={sel?.code ?? null} raise={raise} onCountry={openCountry} onMarker={(id) => { const m = byId.get(id)!; descend(m, m.href) }} renderPreview={(m) => <Preview m={m as HomePlace} />} />

      <AnimatePresence mode="wait">
        {!sel && !leaving && (
          <motion.section key="intro" initial={false} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} className="pointer-events-none absolute inset-x-0 top-18 px-[clamp(1.25rem,3vw,2.5rem)] pt-5 md:inset-y-0 md:right-auto md:flex md:w-[min(46rem,54%)] md:flex-col md:justify-center md:pt-18">
            <h1 className="max-w-[8ch] text-[clamp(3.4rem,8.6vw,8.2rem)]! leading-[0.92]!">Where on <em className="text-ocean">Earth</em> next?</h1>
            <p className="mt-4 max-w-[23rem] text-ink/80 md:mt-6 md:text-lg">Turn the globe, fly down to a real place, and leave with a plan for the whole trip.</p>
            <div className="pointer-events-auto mt-5 max-w-[30rem] md:mt-8"><PlaceSearch big onPick={onHit} /></div>
            <div className="pointer-events-auto mt-4 flex max-w-[30rem] flex-wrap items-center gap-x-6 gap-y-3 md:mt-7">
              {landed && landed !== 'spinning'
                ? <p role="status" className="flex flex-wrap items-center gap-3"><span className="mr-1 font-place text-2xl">{landed.name}{landed.where !== landed.name && `, ${landed.where}`}</span><button className="btn btn-small" onClick={() => descend(landed, landed.href)}>Fly down<Icon name="arrow" className="size-4" /></button><button className="btn btn-quiet btn-small" onClick={spin}>Spin again</button></p>
                : <button className="btn btn-quiet" disabled={landed === 'spinning'} onClick={spin}><Icon name="globe" />{landed ? 'Finding you somewhere' : 'Spin the globe'}</button>}
            </div>
            <nav aria-label="Start with" className="pointer-events-auto mt-9 hidden gap-9 md:flex">{WAYS.map(([i, l, h]) => <Link key={h} href={h} className="group grid justify-items-center gap-2 text-sm font-semibold"><span className="grid size-13 place-items-center rounded-full bg-white text-ocean shadow-(--shadow-lift) transition-colors group-hover:bg-ocean group-hover:text-white"><Icon name={i} className="size-5.5" /></span>{l}</Link>)}</nav>
          </motion.section>
        )}
        {sel && !leaving && (
          <motion.aside key={sel.code} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.6, duration: 0.45 } }} exit={{ opacity: 0 }} aria-label={sel.name}
            className="float absolute inset-x-3 bottom-3 max-h-[50dvh] overflow-auto p-6 md:left-auto md:right-6 md:top-24 md:bottom-6 md:max-h-none md:w-[25rem] md:p-7">
            <button className="inline-flex items-center gap-2 text-sm font-semibold text-sea" onClick={close}><Icon name="back" className="size-4" />The whole Earth</button>
            <h1 className="mt-4 text-[clamp(2.6rem,4.4vw,3.9rem)]!">{sel.name}</h1>
            {info.loading && <Loading>Reading the atlas</Loading>}
            {info.error && <Notice error={info.error} retry={info.reload} />}
            {info.data?.country.code === sel.code && <>
              <p className="mt-2 text-mist">{[info.data.country.capital && `Capital ${info.data.country.capital}`, info.data.country.languages.slice(0, 3).join(', ')].filter(Boolean).join('. ')}</p>
              {info.data.destinations.map((d: any) => { const p = byId.get(`d:${d.slug}`); return (
                <button key={d.slug} className="group relative mt-5 block w-full overflow-hidden rounded-[16px] border border-line text-left" onClick={() => descend(d, d.href)}>
                  {p?.photo && <img src={p.photo} alt={p.shows} className="aspect-16/9 w-full object-cover" />}
                  <span className="flex items-center justify-between gap-3 px-4 py-3"><span><span className="block font-place text-2xl leading-tight">Enter {d.name} in 3D</span><span className="text-sm text-mist">{d.tags.join(', ')}</span></span><span className="grid size-9 shrink-0 place-items-center rounded-full bg-tint text-sea transition-colors group-hover:bg-ocean group-hover:text-white"><Icon name="arrow" className="size-4" /></span></span>
                </button>) })}
              {info.data.landmarks.length > 0 && <><h3 className="mt-7">Landmarks</h3><ul className="mt-1">{info.data.landmarks.map((l: any) => <li key={l.slug}><button className="flex w-full justify-between gap-4 border-b border-line py-2.5 text-left hover:text-sea" onClick={() => descend(byId.get(l.slug)!, `/explore/${l.slug}`)}><span>{l.name}</span><span className="text-sm text-mist">{l.city}</span></button></li>)}</ul></>}
              <h3 className="mt-7">Fly to a city</h3>
              <div className="mt-3 flex flex-wrap gap-2">{info.data.cities.map((c: any) => <button key={c.id} className="choice" onClick={() => descend(c, `/city/${c.id}`)}>{c.name}</button>)}</div>
              <Link href={`/country/${sel.code}`} className="btn btn-quiet mt-8 w-full">Travel guide to {sel.name}</Link>
            </>}
          </motion.aside>
        )}
      </AnimatePresence>
      <Link href="/credits" className="absolute bottom-2 right-4 z-[7] hidden text-xs text-mist underline underline-offset-2 md:block">Photo and data credits</Link>
      <div className={`cloud pointer-events-none absolute inset-0 z-30 transition-opacity duration-700 ${leaving ? 'opacity-95 delay-[1500ms]' : 'opacity-0'}`} />
    </div>
  )
}
