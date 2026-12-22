'use client'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { api, ApiError, useApi } from '@/lib/client'

export function Notice({ error, retry, children }: { error?: ApiError | Error; retry?: () => void; children?: React.ReactNode }) {
  const off = error instanceof ApiError && error.code === 'not_configured'
  return (
    <div role={error ? 'alert' : undefined} className={`border-l-2 ${off || !error ? 'border-amber' : 'border-coral'} py-1 pl-4 text-ivory/90`}>
      {error && <p>{error.message}</p>}
      {children}
      {retry && !off && <button className="link mt-1" onClick={retry}>Try again</button>}
    </div>
  )
}
export const Loading = ({ children = 'Loading' }: { children?: React.ReactNode }) => <p role="status" className="animate-pulse text-mist">{children}</p>

export type Hit = { type: string; id: string; name: string; detail: string; href: string; lat: number; lng: number }

/** Accessible combobox over a search endpoint. */
function Combo<T>({ label, placeholder, url, render, idOf, onPick, value, big }: { label: string; placeholder: string; url: (q: string) => string; render: (h: T) => React.ReactNode; idOf: (h: T) => string; onPick: (h: T) => string | void; value?: string; big?: boolean }) {
  const [q, setQ] = useState(value ?? '')
  const [hits, setHits] = useState<T[]>([])
  const [open, setOpen] = useState(false)
  const [i, setI] = useState(0)
  const [empty, setEmpty] = useState(false)
  const id = useId(), picked = useRef(value ?? '')
  useEffect(() => { if (value !== undefined) { picked.current = value; setQ(value) } }, [value])
  useEffect(() => {
    if (q.trim().length < 2 || q === picked.current) { setHits([]); setEmpty(false); return }
    let live = true
    const t = setTimeout(() => api(url(q)).then((r) => { if (live) { setHits(r.hits); setI(0); setEmpty(!r.hits.length); setOpen(true) } }, () => {}), 160)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])
  const pick = (h: T) => { const t = onPick(h) ?? ''; picked.current = t; setQ(t); setOpen(false); setHits([]) }
  return (
    <div className="relative">
      <input className={`input ${big ? 'h-14 bg-midnight/85! text-lg' : ''}`} role="combobox" aria-label={label} aria-expanded={open && !!hits.length} aria-controls={id} aria-activedescendant={hits[i] ? `${id}-${i}` : undefined} autoComplete="off" placeholder={placeholder} value={q}
        onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)) }
          else if (e.key === 'Enter' && hits[i]) { e.preventDefault(); pick(hits[i]) }
          else if (e.key === 'Escape') setOpen(false)
        }} />
      {open && (hits.length > 0 || empty) && (
        <ul id={id} role="listbox" className="absolute z-30 mt-1 max-h-80 w-full overflow-auto rounded-md border border-line bg-deep py-1">
          {hits.map((h, k) => <li key={idOf(h)} id={`${id}-${k}`} role="option" aria-selected={k === i} onMouseDown={(e) => { e.preventDefault(); pick(h) }} onMouseEnter={() => setI(k)} className={`cursor-pointer px-3 py-2 ${k === i ? 'bg-raised' : ''}`}>{render(h)}</li>)}
          {empty && <li className="px-3 py-2 text-mist">No match. Check the spelling or try a nearby city.</li>}
        </ul>
      )}
    </div>
  )
}

export const PlaceSearch = ({ onPick, big }: { onPick: (h: Hit) => void; big?: boolean }) => (
  <Combo<Hit> big={big} label="Search countries, cities and landmarks" placeholder="Search a country, city or landmark" url={(q) => `/api/search?q=${encodeURIComponent(q)}`} idOf={(h) => h.type + h.id} onPick={(h) => { onPick(h); return h.name }}
    render={(h) => <span className="flex justify-between gap-4"><span>{h.name}</span><span className="text-sm text-mist">{h.type === 'country' ? h.detail : `${h.type}, ${h.detail}`}</span></span>} />
)
export const CitySearch = ({ value, onPick, clear }: { value?: string; onPick: (h: Hit) => void; clear?: boolean }) => (
  <Combo<Hit> value={value} label="City" placeholder="City" url={(q) => `/api/search?q=${encodeURIComponent(q)}&only=city`} idOf={(h) => h.id} onPick={(h) => { onPick(h); return clear ? '' : h.name }}
    render={(h) => <span className="flex justify-between gap-4"><span>{h.name}</span><span className="text-sm text-mist">{h.detail}</span></span>} />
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
        <button type="button" className="btn btn-quiet px-0! w-11" aria-label={`Fewer: ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <output className="num w-9 text-center text-lg text-ivory">{value}</output>
        <button type="button" className="btn btn-quiet px-0! w-11" aria-label={`More: ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  )
}

export function SaveButton({ id, name, href }: { id: string; name: string; href: string }) {
  const { data, error } = useApi<{ saved: { id: string }[] }>('/api/saved')
  const [on, setOn] = useState<boolean | null>(null)
  const saved = on ?? data?.saved.some((s) => s.id === id) ?? false
  return <button className="btn btn-quiet" aria-pressed={saved} disabled={!data && !error} onClick={() => { setOn(!saved); api('/api/saved', { id, name, href, saved: !saved }).catch(() => setOn(saved)) }}>{saved ? 'Saved' : 'Save'}</button>
}

export type TripRow = { id: string; title: string; startDate: string; days: number; total: string | null; currency: string }
export const TripPicker = ({ trips, value, onChange }: { trips: TripRow[]; value: string; onChange: (id: string) => void }) => (
  <label className="field">Trip<select className="input" value={value} onChange={(e) => onChange(e.target.value)}><option value="">Not linked to a trip</option>{trips.map((t) => <option key={t.id} value={t.id}>{t.title}, {t.startDate}</option>)}</select></label>
)
export const Empty = ({ title, children, href, cta }: { title: string; children: React.ReactNode; href: string; cta: string }) => (
  <div className="max-w-xl py-6"><h2>{title}</h2><p className="mb-5 mt-3 text-mist">{children}</p><Link href={href} className="btn">{cta}</Link></div>
)
