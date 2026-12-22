'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** The globe and the 3D explorer fill the screen, so they carry their own credits instead. */
export default function Footer() {
  if (/^\/($|(city|destination|explore)\/)/.test(usePathname())) return null
  return (
    <footer className="border-t border-line bg-ivory">
      <div className="mx-auto flex max-w-[80rem] flex-wrap items-baseline justify-between gap-x-10 gap-y-4 px-[clamp(1.25rem,4vw,3rem)] py-10">
        <p className="font-place text-2xl">Real places, real distances, prices with a source.</p>
        <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-mist"><Link className="link" href="/credits">Photo and data credits</Link><Link className="link" href="/discover">All destinations</Link></p>
      </div>
    </footer>
  )
}
