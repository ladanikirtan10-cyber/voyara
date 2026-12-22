'use client'
import { useEffect, useState } from 'react'
import { hasArticle, useAbout } from '@/lib/about'
import { reducedMotion } from '@/lib/client'
import type { Place } from '@/lib/types'
import { Icon } from './Icon'

const HOLD = 11000 // long enough for the flight and two sentences
const opening = (t: string) => { const s = t.replace(/\s*\([^()]*\)/g, '').split('\n')[0], m = s.match(/^.{60,230}?[.!?](?=\s|$)/); return m ? m[0] : s.length > 230 ? `${s.slice(0, s.lastIndexOf(' ', 220))}…` : s }

/** A guided flight: the camera goes from place to place while a card says what is below. The traveller can stop, step or steer at any time. */
export default function Story({ stops, at, when, onGo, onMore, onClose }: { stops: Place[]; at: number; when?: string; onGo: (i: number) => void; onMore?: () => void; onClose: () => void }) {
  const x = stops[at], { data, loading } = useAbout(x)
  const plain = [x.what ?? x.category ?? x.kind, x.elevation && `${x.elevation.toLocaleString('en')} m`, `mapped by ${x.source}`].filter(Boolean).join(', ')
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const [bad, setBad] = useState(''), last = at === stops.length - 1
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => (last ? setPlaying(false) : onGo(at + 1)), HOLD)
    return () => clearTimeout(t)
  }, [playing, at, last]) // eslint-disable-line react-hooks/exhaustive-deps
  const pic = data?.photos?.[0]
  return (
    <section aria-label="Guided flight" className="float absolute inset-x-3 bottom-23 z-20 overflow-hidden sm:right-auto sm:w-[25rem] md:bottom-26 md:left-6">
      <div className="flex gap-4 p-3">
        {pic && bad !== pic.url && <a className="shrink-0" href={pic.page} target="_blank" rel="noreferrer" title={`${pic.artist}, ${pic.license}`}><img key={pic.url} src={pic.url} alt={pic.title} onError={() => setBad(pic.url)} className="h-32 w-28 rounded-[14px] object-cover sm:h-36 sm:w-34" /></a>}
        <div className="min-w-0 flex-1 py-1 pr-1">
          <h2 className="text-[1.7rem]!">{x.name}</h2>
          {when && <p className="num mt-0.5 text-sm font-semibold text-sea">{when}</p>}
          <p aria-live="polite" className="mt-1.5 line-clamp-4 text-sm text-mist">{data?.article ? opening(data.article.intro) : hasArticle(x) && loading ? 'Opening the article' : plain}</p>
          {onMore && <button className="link mt-1.5 text-sm" onClick={onMore}>Details and hotels nearby</button>}
        </div>
      </div>
      <div className="flex items-center gap-1 border-t border-line px-3 py-1.5">
        <button className="grid size-10 place-items-center rounded-full hover:bg-tint" aria-label="Previous place" disabled={!at} onClick={() => onGo(at - 1)}><Icon name="back" /></button>
        <button className="grid size-10 place-items-center rounded-full hover:bg-tint" aria-label={playing ? 'Pause the flight' : 'Play the flight'} onClick={() => { if (!playing && last) onGo(0); setPlaying(!playing) }}><Icon name={playing ? 'pause' : 'play'} /></button>
        <button className="grid size-10 place-items-center rounded-full hover:bg-tint" aria-label="Next place" disabled={last} onClick={() => onGo(at + 1)}><Icon name="arrow" /></button>
        <span className="num ml-2 text-sm text-mist">{at + 1} of {stops.length}</span>
        <button className="ml-auto grid size-10 place-items-center rounded-full hover:bg-tint" aria-label="End the flight" onClick={onClose}><Icon name="close" /></button>
      </div>
    </section>
  )
}
