'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '@/lib/client'
import type { Shot } from '@/lib/photos'
import { Icon } from './Icon'

export type Room = { slug: string; name: string; where: string; tags: string[]; env: string; href: string; shot?: Shot }

/** Two ways through the same places: wander past them like pictures on a wall, or read them as an index. */
export default function Gallery({ rooms, kinds }: { rooms: Room[]; kinds: [string, string][] }) {
  const [env, setEnv] = useState('all')
  const [index, setIndex] = useState(false)
  const [end, setEnd] = useState<[boolean, boolean]>([true, false])
  const wall = useRef<HTMLUListElement>(null)
  const list = env === 'all' ? rooms : rooms.filter((r) => r.env === env)

  // Pictures away from the middle turn towards the viewer, as they do when you walk along a gallery wall.
  const hang = () => {
    const w = wall.current
    if (!w) return
    setEnd([w.scrollLeft < 8, w.scrollLeft > w.scrollWidth - w.clientWidth - 8])
    if (reducedMotion()) return
    const mid = w.getBoundingClientRect().left + w.clientWidth / 2
    for (const li of w.children as unknown as HTMLElement[]) {
      const b = li.getBoundingClientRect(), off = Math.max(-1, Math.min(1, (b.left + li.offsetWidth / 2 - mid) / (w.clientWidth * 0.62)))
      ;(li.firstElementChild as HTMLElement).style.transform = `perspective(1400px) rotateY(${(-off * 24).toFixed(1)}deg) translateZ(${(-Math.abs(off) * 70).toFixed(0)}px)`
    }
  }
  const frame = useRef(0)
  const onScroll = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(hang) }
  useEffect(() => { wall.current?.scrollTo(0, 0); hang(); addEventListener('resize', onScroll); return () => { removeEventListener('resize', onScroll); cancelAnimationFrame(frame.current) } }, [env, index]) // eslint-disable-line react-hooks/exhaustive-deps
  const step = (d: number) => wall.current?.scrollBy({ left: d * wall.current.clientWidth * 0.62, behavior: reducedMotion() ? 'auto' : 'smooth' })

  return (
    <section aria-label="Places to enter in 3D">
      <div className="mx-auto flex max-w-[80rem] flex-wrap items-center justify-between gap-4 px-[clamp(1.25rem,4vw,3rem)]">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of place">{[['all', 'Everywhere'], ...kinds].map(([k, l]) => <button key={k} className="choice" aria-pressed={env === k} onClick={() => setEnv(k)}>{l}</button>)}</div>
        <div className="flex gap-2">
          <button className="btn btn-quiet btn-small" onClick={() => setIndex(!index)}>{index ? 'Wander the gallery' : 'Show as a list'}</button>
          {!index && <><button className="grid size-9.5 place-items-center rounded-full border border-[#cfd9e3] bg-white hover:border-ocean" aria-label="Earlier places" disabled={end[0]} onClick={() => step(-1)}><Icon name="back" className="size-4" /></button><button className="grid size-9.5 place-items-center rounded-full border border-[#cfd9e3] bg-white hover:border-ocean" aria-label="More places" disabled={end[1]} onClick={() => step(1)}><Icon name="arrow" className="size-4" /></button></>}
        </div>
      </div>
      {index ? (
        <ul className="mx-auto mt-8 grid max-w-[80rem] gap-x-12 px-[clamp(1.25rem,4vw,3rem)] md:grid-cols-2">{list.map((r) => <li key={r.slug} className="border-b border-line"><Link className="group flex items-center gap-4 py-3" href={r.href}>{r.shot && <img src={r.shot.src} alt="" loading="lazy" className="h-16 w-22 shrink-0 rounded-[12px] object-cover" />}<span className="min-w-0 flex-1"><span className="block font-place text-2xl leading-tight group-hover:text-sea">{r.name}</span><span className="text-sm text-mist">{r.tags.join(', ')}</span></span><Icon name="arrow" className="size-4 text-ocean" /></Link></li>)}</ul>
      ) : (
        <ul ref={wall} onScroll={onScroll} className="mt-8 flex snap-x items-end gap-4 overflow-x-auto px-[clamp(1.25rem,calc((100vw-80rem)/2+3rem),50vw)] pb-8 pt-2 [scrollbar-width:thin] md:gap-6">
          {list.map((r, i) => (
            <li key={r.slug} className={`shrink-0 snap-center ${['w-72 md:w-96', 'w-64 md:w-76', 'w-72 md:w-88'][i % 3]}`}>
              <div className="will-change-transform">
                <Link href={r.href} className="group block">
                  {r.shot && <img src={r.shot.src} alt={r.shot.shows} loading={i < 4 ? 'eager' : 'lazy'} className={`w-full rounded-[20px] object-cover ${['h-[22rem] md:h-[29rem]', 'h-[19rem] md:h-[24rem]', 'h-[21rem] md:h-[27rem]'][i % 3]}`} />}
                  <span className="mt-4 flex items-start justify-between gap-3"><span><span className="block font-place text-[2.1rem] leading-none transition-colors group-hover:text-sea">{r.name}</span><span className="mt-1.5 block text-sm text-mist">{r.where !== r.name && `${r.where}. `}{r.tags.join(', ')}</span></span><span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-sea transition-colors group-hover:bg-ocean group-hover:text-white"><Icon name="arrow" className="size-4" /></span></span>
                </Link>
                {r.shot && <p className="credit mt-2 truncate">{r.shot.shows}. <a className="underline underline-offset-2" href={r.shot.page} target="_blank" rel="noreferrer">{r.shot.artist}, {r.shot.license}</a></p>}
              </div>
            </li>))}
        </ul>)}
    </section>
  )
}
