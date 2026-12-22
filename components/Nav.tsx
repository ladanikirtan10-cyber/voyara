'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/lib/client'
import { Icon } from './Icon'

const LINKS = [['/', 'Explore'], ['/discover', 'Destinations'], ['/hotels', 'Hotels'], ['/flights', 'Flights'], ['/trips', 'My trips'], ['/budget', 'Budget'], ['/assistant', 'Companion']]
/** Places reached from the globe or the gallery belong to the section they were found in. */
const section = (path: string) => (path === '/' ? '/' : /^\/(country|city|destination|explore)\//.test(path) ? '/discover' : path)

export default function Nav() {
  const path = usePathname(), here = section(path)
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState<{ name: string } | null>(null)
  useEffect(() => { setOpen(false); api('/api/auth').then((r) => setUser(r.user), () => {}) }, [path])
  const account = user ? '/profile' : '/login'
  return (
    <header className={`fixed inset-x-0 top-0 z-40 ${(path === '/' || /^\/(city|destination|explore)\//.test(path)) && !open ? 'bg-linear-to-b from-white from-60% to-white/0 pb-6' : 'border-b border-line bg-paper'}`}>
      <div className="flex h-18 items-center gap-8 px-[clamp(1.25rem,3vw,2.5rem)]">
        <Link href="/" className="flex items-center gap-2 font-place text-[1.65rem] leading-none tracking-[0.02em]" aria-label="Voyara, home">
          {/* A paper plane folded from the letter V. */}
          <svg viewBox="0 0 32 32" aria-hidden className="size-7"><path d="M2 6.500 30 4 14.500 28l-2.300-11.200z" fill="#2878c8" /><path d="M30 4 12.200 16.800 2 6.500z" fill="#69a9e6" /><path d="M12.200 16.800 14.500 28l3.300-8.200z" fill="#185a91" /></svg>
          VOYARA
        </Link>
        <nav id="menu" aria-label="Main" className={`${open ? 'flex' : 'hidden'} absolute inset-x-0 top-18 h-[calc(100dvh-4.5rem)] flex-col bg-paper px-5 py-4 xl:static xl:flex xl:h-auto xl:flex-row xl:items-center xl:gap-7 xl:bg-transparent xl:p-0`}>
          {LINKS.map(([h, l]) => <Link key={h} href={h} aria-current={(h === '/' ? here === '/' : here.startsWith(h)) ? 'page' : undefined} className="border-line py-3.5 text-lg font-semibold text-ink/80 transition-colors hover:text-sea aria-[current=page]:text-sea max-xl:border-b xl:border-b-2 xl:border-transparent xl:py-1.5 xl:text-[0.92rem] xl:aria-[current=page]:border-ocean">{l}</Link>)}
          <Link href={account} className="py-3.5 text-lg font-semibold text-ink/80 sm:hidden">{user ? user.name : 'Sign in'}</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          <Link href={account} className="hidden max-w-40 truncate px-2 text-[0.92rem] font-semibold text-ink/80 hover:text-sea sm:block">{user ? user.name : 'Sign in'}</Link>
          <Link href="/plan" className="btn btn-small">Plan a trip</Link>
          <button className="round shadow-none! border border-line xl:hidden" aria-expanded={open} aria-controls="menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : 'menu'} /></button>
        </div>
      </div>
    </header>
  )
}
