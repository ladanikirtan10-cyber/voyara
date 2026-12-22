import './globals.css'
import type { Metadata } from 'next'
import Footer from '@/components/Footer'
import Nav from '@/components/Nav'

export const metadata: Metadata = { title: { default: 'Voyara', template: '%s | Voyara' }, description: 'Fly over the real Earth, explore places in 3D, and build a complete trip with sourced prices.' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body>
      <a href="#main" className="btn fixed left-2 top-2 z-50 -translate-y-20 focus:translate-y-0">Skip to content</a>
      <Nav />
      <main id="main">{children}</main>
      <Footer />
    </body></html>
  )
}
