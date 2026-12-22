import Link from 'next/link'
import DiscoverSearch from '@/components/DiscoverSearch'
import Gallery from '@/components/Gallery'
import { DESTINATIONS, type Env, envsOf, isCity } from '@/lib/environments'
import { COUNTRIES, country, findCity } from '@/lib/geo'
import { FEATURED, LANDMARKS } from '@/lib/landmarks'
import { shot } from '@/lib/photos'
export const metadata = { title: 'Destinations' }
const GROUPS: [Env, string][] = [['coast', 'Beaches and islands'], ['mountain', 'Mountains'], ['urban', 'Cities'], ['heritage', 'History and culture'], ['nature', 'Nature and wildlife'], ['desert', 'Deserts']]
export default function Page() {
  const regions = [...new Set(COUNTRIES.map((c) => c.region))].filter((r) => r !== 'Antarctic').sort()
  // Neighbours on the wall should differ, so the kinds of place take turns.
  const by = GROUPS.map(([e]) => DESTINATIONS.filter((d) => envsOf(d.tags)[0] === e))
  const order = Array.from({ length: Math.max(...by.map((g) => g.length)) }, (_, i) => by.flatMap((g) => g[i] ?? [])).flat()
  const rooms = order.map((d) => ({ slug: d.slug, name: d.name, where: country(d.country)!.name, tags: d.tags, env: envsOf(d.tags)[0], href: `${isCity(d) ? `/city/${findCity(d.base, d.country)!.id}` : `/destination/${d.slug}`}?arrive=1`, shot: shot(d.slug) }))
  return (
    <div className="pb-0 pt-28">
      <div className="page relative z-10 pb-7! pt-0!"><div className="flex flex-wrap items-end justify-between gap-x-14 gap-y-7"><h1 className="max-w-[12ch]">Pick a place and walk in</h1>
        <div className="w-full max-w-[29rem]"><p className="mb-4 text-mist">Or type any town, village or island on Earth. Every one opens as a 3D landscape.</p><DiscoverSearch /></div></div></div>
      <Gallery rooms={rooms} kinds={GROUPS} />
      <div className="mt-16 bg-ivory"><div className="page py-16!">
        <h2>Landmarks by country</h2>
        <div className="mt-8 columns-1 gap-12 sm:columns-2 lg:columns-3">
          {FEATURED.map((code) => { const c = country(code)!; return (
            <section key={code} className="mb-9 break-inside-avoid"><h3><Link className="hover:text-sea" href={`/country/${code}`}>{c.name}</Link></h3>
              <ul className="mt-1.5 text-ink/85">{LANDMARKS.filter((l) => l.country === code).map((l) => <li key={l.slug}><Link className="inline-block py-1 hover:text-sea" href={`/explore/${l.slug}`}>{l.name}</Link></li>)}</ul></section>) })}
        </div></div></div>
      <div className="page py-16!"><h2 className="mb-4">Every country</h2>
        {regions.map((r) => <details key={r} className="group border-b border-line"><summary className="py-4 font-place text-2xl">{r}</summary><ul className="columns-2 pb-5 sm:columns-3 lg:columns-4">{COUNTRIES.filter((c) => c.region === r).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <li key={c.code}><Link className="inline-block py-1 text-ink/85 hover:text-sea" href={`/country/${c.code}`}>{c.name}</Link></li>)}</ul></details>)}</div>
    </div>
  )
}
