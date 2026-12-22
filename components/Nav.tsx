'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/lib/client'

const LINKS = [['/discover', 'Destinations'], ['/hotels', 'Hotels'], ['/flights', 'Flights'], ['/trips', 'My trips'], ['/budget', 'Budget'], ['/assistant', 'Companion']]

export default function Nav() {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState<{ name: string } | null>(null)
  useEffect(() => { setOpen(false); api('/api/auth').then((r) => setUser(r.user), () => {}) }, [path])
  const over = path === '/' // the globe floats in space, so the bar is clear and its text is white
  return (
    <header className={`fixed inset-x-0 top-0 z-40 ${over ? 'pointer-events-none text-white' : 'border-b border-line bg-paper'}`}>
      <div className="flex h-16 items-center gap-7 px-[clamp(1.1rem,4vw,2.5rem)]">
        <Link href="/" className="pointer-events-auto font-place text-[1.7rem] tracking-tight">Voyara</Link>
        <nav aria-label="Main" className={`pointer-events-auto ${open ? 'flex' : 'hidden'} absolute inset-x-0 top-16 flex-col border-b border-line bg-paper px-5 py-3 lg:static lg:flex lg:flex-row lg:items-center lg:gap-6 lg:border-0 lg:p-0 ${over ? 'text-ink lg:bg-transparent lg:text-white' : ''}`}>
          {LINKS.map(([h, l]) => <Link key={h} href={h} aria-current={path.startsWith(h) ? 'page' : undefined} className="py-2.5 opacity-85 hover:opacity-100 aria-[current=page]:text-sea lg:py-1">{l}</Link>)}
          <Link href={user ? '/profile' : '/login'} className="py-2.5 opacity-85 sm:hidden">{user ? user.name : 'Sign in'}</Link>
        </nav>
        <div className="pointer-events-auto ml-auto flex items-center gap-2">
          <Link href={user ? '/profile' : '/login'} className="hidden px-2 opacity-85 hover:opacity-100 sm:block">{user ? user.name : 'Sign in'}</Link>
          <Link href="/plan" className="btn btn-small">Plan a trip</Link>
          <button className="btn btn-quiet btn-small bg-paper! text-ink lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button>
        </div>
      </div>
    </header>
  )
}
