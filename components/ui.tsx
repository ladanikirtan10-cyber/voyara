'use client'
import Link from 'next/link'
import { haversineKm } from '@/lib/pure'
import { useEffect, useId, useRef, useState } from 'react'
import { api, ApiError, useApi } from '@/lib/client'
import type { Shot } from '@/lib/photos'
import { Icon } from './Icon'

export function Notice({ error, retry, children }: { error?: ApiError | Error; retry?: () => void; children?: React.ReactNode }) {
  const off = error instanceof ApiError && error.code === 'not_configured'
  return (
    <div role={error ? 'alert' : undefined} className={`max-w-[70ch] rounded-[14px] px-4 py-3 ${off || !error ? 'bg-ivory' : 'bg-coral/8'}`}>
      {error && <p>{error.message}</p>}
      {children}
      {retry && !off && <button className="link mt-1" onClick={retry}>Try again</button>}
    </div>
  )
}
export const Loading = ({ children = 'Loading' }: { children?: React.ReactNode }) => <p role="status" className="animate-pulse text-mist">{children}</p>

export type Hit = { type: string; id: string; name: string; detail: string; href: string; lat: number; lng: number; code?: string; wide?: boolean }

/** Accessible combobox over a search endpoint. */
function Combo<T>({ label, placeholder, url, full, render, idOf, onPick, value, big }: { label: string; placeholder: string; url: (q: string) => string; full?: (q: string) => string; render: (h: T) => React.ReactNode; idOf: (h: T) => string; onPick: (h: T) => string | void; value?: string; big?: boolean }) {
  const [q, setQ] = useState(value ?? '')
  const [hits, setHits] = useState<T[]>([])
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  const [empty, setEmpty] = useState(false)
  const [world, setWorld] = useState<{ busy?: boolean; msg?: string }>({}) // the submitted, worldwide search
  const moved = useRef(false) // Enter takes the highlighted row only once the arrow keys have chosen one
  const id = useId(), picked = useRef(value ?? '')
  useEffect(() => { if (value !== undefined) { picked.current = value; setQ(value) } }, [value])
  useEffect(() => {
    setWorld({})
    if (q.trim().length < 2 || q === picked.current) { setHits([]); setEmpty(false); return }
    let live = true
    const t = setTimeout(() => api(url(q)).then((r) => { if (live) { setHits(r.hits); setI(0); setEmpty(!r.hits.length); setOpen(true) } }, () => {}), 160)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])
  const now = useRef(q); now.current = q
  const everywhere = async () => {
    if (!full || q.trim().length < 2) return
    const asked = q
    setWorld({ busy: true }); setOpen(true)
    try {
      const r = await api(full(asked))
      if (now.current !== asked) return
      if (r.sure) return pick(r.hits[0])
      setHits(r.hits); setI(0); setEmpty(false)
      setWorld({ msg: r.hits.length ? `Which one do you mean?${r.down.length ? ` (${r.down.join(' and ')} did not answer, so this list may be incomplete.)` : ''}` : r.down.length ? `${r.down.join(' and ')} did not answer. Try again in a minute.` : 'No place on Earth matches that. Check the spelling, or add the country after a comma.' })
    } catch (e) { setWorld({ msg: (e as Error).message }) }
  }
  const pick = (h: T) => { const t = onPick(h) ?? ''; picked.current = t; setQ(t); setOpen(false); setHits([]); setWorld({}) }
  return (
    <div className="relative">
      <Icon name="search" className={`pointer-events-none absolute top-1/2 z-1 -translate-y-1/2 text-mist ${big ? 'left-5 size-5' : 'left-3.5 size-4.5'}`} />
      <input className={`input ${big ? 'h-15 rounded-full! border-white! pl-13! pr-16! text-[1.05rem]! shadow-(--shadow-lift) md:h-17' : 'pl-10!'}`} role="combobox" aria-label={label} aria-expanded={open && !!hits.length} aria-controls={id} aria-activedescendant={hits[i] ? `${id}-${i}` : undefined} autoComplete="off" placeholder={placeholder} value={q}
        onChange={(e) => { moved.current = false; setQ(e.target.value) }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => (moved.current ? Math.min(x + 1, hits.length - 1) : 0)); moved.current = true }
          else if (e.key === 'ArrowUp') { e.preventDefault(); moved.current = true; setI((x) => Math.max(x - 1, 0)) }
          else if (e.key === 'Enter' && full && q !== picked.current && !world.msg && !moved.current) { e.preventDefault(); everywhere() }
          else if (e.key === 'Enter' && hits[i]) { e.preventDefault(); pick(hits[i]) }
          else if (e.key === 'Escape') setOpen(false)
        }} />
      {big && <button type="button" aria-label="Search" disabled={q.trim().length < 2 || world.busy} className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-ocean text-white transition-colors enabled:hover:bg-sea disabled:opacity-100! md:size-13" onMouseDown={(e) => e.preventDefault()} onClick={everywhere}><Icon name="arrow" /></button>}
      {open && (hits.length > 0 || empty || world.busy || world.msg) && (
        <ul id={id} role="listbox" className="float absolute z-30 mt-2 max-h-80 w-full overflow-auto py-2">
          {world.msg && <li role="presentation" className="px-5 py-2 text-sm text-mist">{world.msg}</li>}
          {hits.map((h, k) => <li key={idOf(h)} id={`${id}-${k}`} role="option" aria-selected={k === i} onMouseDown={(e) => { e.preventDefault(); pick(h) }} onMouseEnter={() => setI(k)} className={`cursor-pointer px-5 py-2.5 ${k === i ? 'bg-tint' : ''}`}>{render(h)}</li>)}
          {empty && !full && <li className="px-5 py-2 text-mist">No match. Check the spelling or try a nearby city.</li>}
          {full && !world.msg && <li role="presentation" className="border-t border-line px-5 py-2.5">{world.busy ? <span className="animate-pulse text-mist">Searching the whole world</span> : <button type="button" className="link text-left" onMouseDown={(e) => { e.preventDefault(); everywhere() }}>Search the whole world for “{q.trim()}”</button>}</li>}
        </ul>
      )}
    </div>
  )
}

export const PlaceSearch = ({ onPick, big }: { onPick: (h: Hit) => void; big?: boolean }) => (
  <Combo<Hit> big={big} label="Search any place on Earth" placeholder="Any country, town, island or landmark" url={(q) => `/api/search?q=${encodeURIComponent(q)}`} full={(q) => `/api/search?full=1&q=${encodeURIComponent(q)}`} idOf={(h) => h.type + h.id} onPick={(h) => { onPick(h); return h.name }}
    render={(h) => <span className="flex justify-between gap-4"><span>{h.name}</span><span className="text-right text-sm text-mist">{h.type === 'country' || h.type === 'place' ? h.detail : `${h.type}, ${h.detail}`}</span></span>} />
)
export const CitySearch = ({ value, onPick, clear }: { value?: string; onPick: (h: Hit) => void; clear?: boolean }) => (
  <Combo<Hit> value={value} label="Destination" placeholder="Any country, town, village, island or region" url={(q) => `/api/search?q=${encodeURIComponent(q)}`} full={(q) => `/api/search?full=1&q=${encodeURIComponent(q)}`} idOf={(h) => h.type + h.id} onPick={(h) => { onPick(h); return clear ? '' : h.name }}
    render={(h) => <span className="flex justify-between gap-4"><span>{h.name}</span><span className="text-right text-sm text-mist">{h.type === 'country' ? `Country, ${h.detail}` : h.type === 'landmark' ? `Landmark, ${h.detail}` : h.detail}</span></span>} />
)
export const AirportSearch = ({ label, value, onPick }: { label: string; value?: string; onPick: (iata: string, city: string) => void }) => (
  <Combo<any> value={value} label={label} placeholder="City or airport code" url={(q) => `/api/search?type=airport&q=${encodeURIComponent(q)}`} idOf={(h) => h.iata} onPick={(h) => { onPick(h.iata, h.city); return h.iata }}
    render={(h) => <span className="flex justify-between gap-4"><span>{h.city} <span className="text-mist">{h.name}</span></span><b>{h.iata}</b></span>} />
)

export function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: readonly (readonly [T, string])[]; value: T | T[]; onChange: (v: T) => void }) {
  return (
    <fieldset><legend className="mb-1.5 text-sm text-mist">{label}</legend>
      <div className="flex flex-wrap gap-2">{options.map(([v, l]) => <button type="button" key={v} className="choice" aria-pressed={Array.isArray(value) ? value.includes(v) : value === v} onClick={() => onChange(v)}>{l}</button>)}</div>
    </fieldset>
  )
}
export function Num({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="field"><span>{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" className="btn btn-quiet size-11.5 p-0!" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" className="size-4" /></button>
        <output className="num w-9 text-center text-lg text-ink">{value}</output>
        <button type="button" className="btn btn-quiet size-11.5 p-0!" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" className="size-4" /></button>
      </div>
    </div>
  )
}

export function SaveButton({ id, name, href, className = '' }: { id: string; name: string; href: string; className?: string }) {
  const { data, error } = useApi<{ saved: { id: string }[] }>('/api/saved')
  const [on, setOn] = useState<boolean | null>(null)
  const saved = on ?? data?.saved.some((s) => s.id === id) ?? false
  return <button className={`btn btn-quiet ${className}`} aria-pressed={saved} disabled={!data && !error} onClick={() => { setOn(!saved); api('/api/saved', { id, name, href, saved: !saved }).catch(() => setOn(saved)) }}><Icon name="heart" className={`size-4.5 ${saved ? 'fill-coral text-coral' : ''}`} />{saved ? 'Saved' : 'Save'}</button>
}

export type TripRow = { id: string; title: string; startDate: string; days: number; total: string | null; currency: string; shot?: Shot; places?: { id: number; name: string; lat: number; lng: number }[] }
/** Trips with a stop within a day's reach of a place, nearest first. */
export const tripsNear = (trips: TripRow[], at: { lat: number; lng: number }) => trips.map((t) => ({ t, d: Math.min(Infinity, ...(t.places ?? []).map((p) => haversineKm(p, at))) })).filter((x) => x.d <= 150).sort((a, b) => a.d - b.d).map((x) => x.t)
export const TripPicker = ({ trips, value, onChange }: { trips: TripRow[]; value: string; onChange: (id: string) => void }) => (
  <label className="field">Trip<select className="input" value={value} onChange={(e) => onChange(e.target.value)}><option value="">Not linked to a trip</option>{trips.map((t) => <option key={t.id} value={t.id}>{t.title}, {t.startDate}</option>)}</select></label>
)
export const Empty = ({ title, children, href, cta }: { title: string; children: React.ReactNode; href: string; cta: string }) => (
  <div className="max-w-xl rounded-[20px] bg-ivory p-8 md:p-10"><h2>{title}</h2><p className="mb-6 mt-3 text-mist">{children}</p><Link href={href} className="btn">{cta}</Link></div>
)
