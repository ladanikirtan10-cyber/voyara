import Link from 'next/link'
import DiscoverSearch from '@/components/DiscoverSearch'
import { COUNTRIES, country } from '@/lib/geo'
import { FEATURED, LANDMARKS } from '@/lib/landmarks'
export const metadata = { title: 'Destinations' }
export default function Page() {
  const regions = [...new Set(COUNTRIES.map((c) => c.region))].filter((r) => r !== 'Antarctic').sort()
  return (
    <div className="page">
      <h1>Destinations</h1>
      <div className="mt-6 max-w-xl"><DiscoverSearch /></div>
      <div className="mt-14 columns-1 gap-12 sm:columns-2 lg:columns-3">
        {FEATURED.map((code) => { const c = country(code)!; return (
          <section key={code} className="mb-9 break-inside-avoid"><h2><Link className="hover:text-sea" href={`/country/${code}`}>{c.name}</Link></h2>
            <ul className="mt-2 text-ivory/80">{LANDMARKS.filter((l) => l.country === code).map((l) => <li key={l.slug}><Link className="inline-block py-1 hover:text-sea" href={`/explore/${l.slug}`}>{l.name}</Link></li>)}</ul></section>) })}
      </div>
      <h2 className="mt-12 border-t border-line pt-10">Every country</h2>
      {regions.map((r) => <details key={r} className="border-b border-line"><summary className="py-3.5 font-place text-xl">{r}</summary><ul className="columns-2 pb-5 sm:columns-3 lg:columns-4">{COUNTRIES.filter((c) => c.region === r).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <li key={c.code}><Link className="inline-block py-1 text-ivory/80 hover:text-sea" href={`/country/${c.code}`}>{c.name}</Link></li>)}</ul></details>)}
    </div>
  )
}
