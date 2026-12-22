import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Guide, Weather } from '@/components/Guide'
import { Icon } from '@/components/Icon'
import { SaveButton } from '@/components/ui'
import Visa from '@/components/Visa'
import { DESTINATIONS, isCity } from '@/lib/environments'
import { citiesOf, COUNTRIES, country, findCity } from '@/lib/geo'
import { shot } from '@/lib/photos'
import { LANDMARKS, VISA_LINKS } from '@/lib/landmarks'

type P = { params: Promise<{ code: string }> }
export const generateMetadata = async ({ params }: P) => ({ title: country((await params).code)?.name })
export default async function Page({ params }: P) {
  const c = country((await params).code)
  if (!c) notFound()
  const cap = c.capital ? findCity(c.capital, c.code) : undefined
  const marks = LANDMARKS.filter((l) => l.country === c.code)
  const scenes = DESTINATIONS.filter((d) => d.country === c.code)
  const facts = [['Capital', c.capital], ['Language', c.languages.join(', ')], ['Currency', c.currencies.map((x) => `${x.name} (${x.code})`).join(', ')], ['Region', c.subregion || c.region]].filter((f) => f[1])
  return (
    <div className="page">
      <h1>{c.name}</h1>
      <div className="mt-6 flex flex-wrap gap-3"><Link className="btn" href={`/?c=${c.code}`}>See it on the globe</Link><SaveButton id={`country:${c.code}`} name={c.name} href={`/country/${c.code}`} /></div>
      {scenes.length > 0 && <ul className={`mt-10 grid gap-6 ${scenes.length > 1 ? 'md:grid-cols-2' : ''} ${scenes.length > 2 ? 'xl:grid-cols-3' : ''}`}>{scenes.map((d) => { const s = shot(d.slug); return (
        <li key={d.slug}><Link className="group block" href={`${isCity(d) ? `/city/${findCity(d.base, d.country)!.id}` : `/destination/${d.slug}`}?arrive=1`}>{s && <img src={s.src} alt={s.shows} className={`w-full rounded-[20px] object-cover ${scenes.length > 1 ? 'aspect-4/3' : 'aspect-4/3 md:aspect-21/9'}`} />}<span className="mt-3 flex items-center justify-between gap-3"><span className="font-place text-[1.9rem] leading-tight group-hover:text-sea">Enter {d.name} in 3D</span><span className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-sea transition-colors group-hover:bg-ocean group-hover:text-white"><Icon name="arrow" className="size-4" /></span></span></Link>
          {s && <p className="credit mt-1">{s.shows}. <a className="underline underline-offset-2" href={s.page} target="_blank" rel="noreferrer">{s.artist}, {s.license}</a></p>}</li>) })}</ul>}
      <div className="mt-14 grid gap-14 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-14">
          <Guide type="country" id={c.code} picture={!scenes.length} />
          {cap && <section><h2 className="mb-4">Weather and best season</h2><Weather lat={cap.lat} lng={cap.lng} place={cap.name} /></section>}
          <section><h2 className="mb-4">Visa and entry</h2><Visa destination={c.name} url={VISA_LINKS[c.code]} countries={COUNTRIES.map((x) => [x.code, x.name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]))} /></section>
        </div>
        <aside className="space-y-10">
          <dl className="space-y-3">{facts.map(([k, v]) => <div key={k}><dt className="text-sm text-mist">{k}</dt><dd>{v}</dd></div>)}</dl>
          {marks.length > 0 && <section><h3>Landmarks</h3><ul className="mt-2">{marks.map((l) => <li key={l.slug} className="border-b border-line"><Link className="block py-2.5 hover:text-sea" href={`/explore/${l.slug}`}>{l.name}</Link></li>)}</ul></section>}
          <section><h3>Largest cities</h3><ul className="mt-2">{citiesOf(c.code).map((x) => <li key={x.id} className="border-b border-line"><Link className="flex justify-between py-2.5 hover:text-sea" href={`/city/${x.id}`}>{x.name}<span className="num text-sm text-mist">{x.population.toLocaleString('en')}</span></Link></li>)}</ul><p className="mt-2 text-sm text-mist">City data from GeoNames.</p></section>
        </aside>
      </div>
    </div>
  )
}
