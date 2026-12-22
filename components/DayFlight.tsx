'use client'
import dynamic from 'next/dynamic'
import { useEffect, useMemo, useRef, useState } from 'react'
import { day, duration, useApi } from '@/lib/client'
import { envsOf, type Tag } from '@/lib/environments'
import type { Trip } from '@/lib/trips'
import type { Place } from '@/lib/types'
import { Icon } from './Icon'
import type { Pin } from './MapView'
import Story from './Story'

const MapView = dynamic(() => import('./MapView'), { ssr: false })

/** One day of the itinerary over the real landscape, flown in the order it is planned. */
export default function DayFlight({ trip, index, pins, line, onDay, onClose }: { trip: Trip; index: number; pins: Pin[]; line?: [number, number][]; onDay: (i: number) => void; onClose: () => void }) {
  const d = trip.days[index], stop = trip.stops.find((s) => s.checkin <= d.date && d.date < s.checkout) ?? trip.stops.at(-1)!
  const visits = useMemo(() => d.activities.flatMap((a) => (a.place ? [{ place: a.place as Place, when: `${a.start}, ${duration(a.minutes)}` }] : [])), [d])
  const [at, setAt] = useState<number | null>(visits.length ? 0 : null)
  useEffect(() => setAt(visits.length ? 0 : null), [visits])
  const measured = useApi<{ tags: Tag[] }>(`/api/environment?lat=${stop.lat.toFixed(3)}&lng=${stop.lng.toFixed(3)}`)
  const env = measured.data ? envsOf(measured.data.tags)[0] : undefined
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null, key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    box.current?.focus(); document.body.style.overflow = 'hidden'; addEventListener('keydown', key)
    return () => { document.body.style.overflow = ''; removeEventListener('keydown', key); was?.focus() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const center = visits[0]?.place ?? stop
  return (
    <div ref={box} role="dialog" aria-modal aria-label={`Day ${index + 1} in 3D`} tabIndex={-1} className="fixed inset-0 z-50 bg-paper outline-none">
      <MapView key={stop.cityId} className="absolute! inset-0 rounded-none! border-0!" center={center} zoom={14} pitch={58} bearing={-20} env={env} country={stop.country} pins={pins} line={line} selected={at == null ? null : visits[at]?.place.id} onSelect={(id) => { const i = visits.findIndex((v) => v.place.id === id); if (i >= 0) setAt(i) }} inset={{ lift: at == null ? 0 : 110 }} />
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 bg-[linear-gradient(#fff,rgb(255_255_255/.86)_60%,transparent)] px-5 pb-14 pt-5 md:px-8">
        <div><h2 className="text-[clamp(1.9rem,4vw,3rem)]!">{d.cityName}, day {index + 1}</h2><p className="text-ink/85">{day(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
        <div className="pointer-events-auto flex gap-2">
          <button className="round" aria-label="Previous day" disabled={!index} onClick={() => onDay(index - 1)}><Icon name="back" /></button>
          <button className="round" aria-label="Next day" disabled={index === trip.days.length - 1} onClick={() => onDay(index + 1)}><Icon name="arrow" /></button>
          <button className="btn btn-quiet" onClick={onClose}>Back to the plan</button>
        </div>
      </header>
      {at != null && visits[at] ? <Story key={index} stops={visits.map((v) => v.place)} at={at} when={visits[at].when} onGo={setAt} onClose={() => setAt(null)} />
        : <p className="float absolute bottom-6 left-3 p-5 md:left-6">{visits.length ? <button className="btn" onClick={() => setAt(0)}><Icon name="play" className="size-4" />Fly this day</button> : 'No places are planned for this day yet.'}</p>}
    </div>
  )
}
