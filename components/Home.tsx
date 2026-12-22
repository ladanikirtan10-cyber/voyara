'use client'
import { AnimatePresence, motion } from 'framer-motion'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useMemo, useState } from 'react'
import { useApi } from '@/lib/client'
import type { CountryRef, Focus, Marker } from './Globe'
import { type Hit, Loading, Notice, PlaceSearch } from './ui'

const Globe = dynamic(() => import('./Globe'), { ssr: false, loading: () => <div className="absolute inset-0 grid place-items-center"><p role="status" className="animate-pulse text-white/80">Bringing the Earth into view</p></div> })
type HomeMarker = Marker & { country: string }

// Height above the surface that frames a country, from its area.
const heightFor = (area: number) => Math.min(2.4, Math.max(1.28, 1.2 + Math.sqrt(area) / 3400))

function Preview({ m }: { m: Marker }) {
  const { data } = useApi(`/api/landmark/${m.id}`)
  return (
    <div className="overflow-hidden rounded-md bg-panel text-left">
      {data?.article?.image && <img src={data.article.image} alt="" className="h-28 w-full object-cover" />}
      <div className="px-3 py-2"><p className="font-place text-lg leading-tight">{m.name}</p><p className="text-sm text-mist">{m.detail}</p></div>
    </div>
  )
}

export default function Home({ markers, featured, initial }: { markers: HomeMarker[]; featured: CountryRef[]; initial: CountryRef | null }) {
  const router = useRouter()
  const [sel, setSel] = useState<CountryRef | null>(initial)
  const [focus, setFocus] = useState<Focus | null>(initial && { ...initial, distance: heightFor(initial.area), key: 'init' })
  const [leaving, setLeaving] = useState(false)
  const info = useApi(sel ? `/api/country/${sel.code}` : null)

  const openCountry = useCallback((c: CountryRef) => {
    setSel(c); setFocus({ lat: c.lat, lng: c.lng, distance: heightFor(c.area), key: `${c.code}${Date.now()}` })
    history.replaceState(null, '', `/?c=${c.code}`)
  }, [])
  const descend = useCallback((to: { lat: number; lng: number }, href: string) => {
    router.prefetch(href)
    // The map page opens at this same point and altitude and continues the descent.
    setLeaving(true)
    setFocus({ ...to, distance: 1.22, key: href + Date.now(), onArrive: () => router.push(`${href}?arrive=1`) })
  }, [router])
  const close = () => { setSel(null); setFocus(sel && { lat: sel.lat, lng: sel.lng, distance: 2.9, key: 'out' + Date.now() }); history.replaceState(null, '', '/') }

  const onHit = (h: Hit) => {
    if (h.type === 'country') fetch('/data/countries.json').then((r) => r.json()).then((cs: any[]) => { const c = cs.find((x) => x[1] === h.id); if (c) openCountry({ code: c[1], name: c[2], lat: c[3], lng: c[4], area: c[5] }); else router.push(h.href) })
    else descend(h, h.href)
  }
  const shown = useMemo(() => (sel ? markers.filter((m) => m.country === sel.code) : markers), [markers, sel])

  return (
    <div className="relative h-dvh overflow-hidden bg-black">
      <Globe markers={shown} focus={focus} selected={sel?.code ?? null} onCountry={openCountry} onMarker={(id) => { const m = markers.find((x) => x.id === id)!; descend(m, `/explore/${id}`) }} renderPreview={(m) => <Preview m={m} />} />

      <AnimatePresence mode="wait">
        {!sel && !leaving && (
          <motion.section key="intro" initial={false} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t text-white from-black/85 to-transparent p-[clamp(1.1rem,4vw,2.5rem)] pt-24 md:inset-y-0 md:right-auto md:flex md:w-[29rem] md:flex-col md:justify-end md:bg-none">
            <h1>Where on Earth next?</h1>
            <p className="mt-3 max-w-md text-lg text-white/85">Turn the globe, pick a country and fly down to it. Then build the trip, with every price traced to its source.</p>
            <div className="pointer-events-auto mt-6 max-w-md text-ink"><PlaceSearch big onPick={onHit} /></div>
            <div className="pointer-events-auto mt-4 hidden max-w-md flex-wrap gap-x-4 gap-y-1 sm:flex">{featured.map((c) => <button key={c.code} className="py-1 text-white/80 underline decoration-white/30 underline-offset-4 hover:text-white" onClick={() => openCountry(c)}>{c.name}</button>)}</div>
          </motion.section>
        )}
        {sel && !leaving && (
          <motion.aside key={sel.code} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.6, duration: 0.45 } }} exit={{ opacity: 0 }} aria-label={sel.name}
            className="absolute inset-x-0 bottom-0 max-h-[52dvh] overflow-auto bg-paper p-6 md:left-auto md:right-0 md:top-16 md:max-h-none md:w-[25rem]">
            <button className="link text-sm" onClick={close}>Back to the whole Earth</button>
            <h1 className="mt-3 text-[clamp(2.2rem,4vw,3.4rem)]!">{sel.name}</h1>
            {info.loading && <Loading>Reading the atlas</Loading>}
            {info.error && <Notice error={info.error} retry={info.reload} />}
            {info.data?.country.code === sel.code && <>
              <p className="mt-2 text-mist">{[info.data.country.capital && `Capital ${info.data.country.capital}`, info.data.country.languages.slice(0, 3).join(', ')].filter(Boolean).join('. ')}</p>
              {info.data.destinations.map((d: any) => <button key={d.slug} className="btn mt-4 h-auto w-full flex-col items-start! gap-0! whitespace-normal py-2.5 text-left" onClick={() => descend(d, d.href)}>Enter {d.name} in 3D<span className="text-sm font-normal">{d.tags.join(', ')}</span></button>)}
              {info.data.landmarks.length > 0 && <><h3 className="mt-7">Landmarks</h3><ul className="mt-2">{info.data.landmarks.map((l: any) => <li key={l.slug}><button className="flex w-full justify-between gap-4 border-b border-line py-2.5 text-left hover:text-sea" onClick={() => descend(markers.find((m) => m.id === l.slug)!, `/explore/${l.slug}`)}><span>{l.name}</span><span className="text-sm text-mist">{l.city}</span></button></li>)}</ul></>}
              <h3 className="mt-7">Fly to a city</h3>
              <div className="mt-3 flex flex-wrap gap-2">{info.data.cities.map((c: any) => <button key={c.id} className="choice text-ink! hover:border-sea" onClick={() => descend(c, `/city/${c.id}`)}>{c.name}</button>)}</div>
              <Link href={`/country/${sel.code}`} className="btn btn-quiet mt-8 w-full">Travel guide to {sel.name}</Link>
            </>}
          </motion.aside>
        )}
      </AnimatePresence>
      <div className={`pointer-events-none absolute inset-0 z-30 bg-black transition-opacity duration-700 ${leaving ? 'opacity-60 delay-[1400ms]' : 'opacity-0'}`} />
    </div>
  )
}
