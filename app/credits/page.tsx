import { DESTINATIONS } from '@/lib/environments'
import { licenseUrl, shot } from '@/lib/photos'
export const metadata = { title: 'Credits' }
const DATA: [string, string, string][] = [
  ['Map, buildings, places and hotels', 'OpenStreetMap contributors, through OpenFreeMap', 'https://www.openstreetmap.org/copyright'],
  ['Satellite imagery', 'Sentinel-2 cloudless by EOX, 2016', 'https://s2maps.eu'],
  ['Terrain', 'AWS Terrain Tiles', 'https://registry.opendata.aws/terrain-tiles/'],
  ['The globe', 'Blue Marble surface imagery by NASA Visible Earth', 'https://visibleearth.nasa.gov/'],
  ['Cities', 'GeoNames, CC BY 4.0', 'https://www.geonames.org/'],
  ['Articles and landmark photographs', 'Wikipedia, Wikivoyage and Wikimedia Commons, credited where they appear', 'https://commons.wikimedia.org/'],
  ['Weather', 'Open-Meteo, CC BY 4.0', 'https://open-meteo.com/'],
  ['Price levels', 'World Bank purchasing power parities, CC BY 4.0', 'https://data.worldbank.org/indicator/PA.NUS.PPP'],
  ['Exchange rates', 'Frankfurter, from central bank reference rates', 'https://frankfurter.dev/'],
  ['Airports and where they connect', 'OpenFlights, ODbL', 'https://openflights.org/data'],
  ['Routes', 'OSRM, on OpenStreetMap roads', 'https://project-osrm.org/'],
]
export default function Page() {
  return (
    <div className="page max-w-[62rem]!"><h1>Credits</h1>
      <p className="mt-5 max-w-[60ch] text-lg text-mist">Voyara is built on other people's photographs and open data. The photographs are resized and cropped to fit, and otherwise unchanged.</p>
      <h2 className="mt-14">Destination photographs</h2>
      <ul className="mt-5 grid gap-x-10 sm:grid-cols-2">{DESTINATIONS.map((d) => { const s = shot(d.slug), l = s && licenseUrl(s.license); return s && (
        <li key={d.slug} className="flex gap-4 border-b border-line py-3"><img src={s.src} alt="" loading="lazy" className="h-14 w-19 shrink-0 rounded-[10px] object-cover" /><p className="min-w-0 text-sm"><a className="link" href={s.page} target="_blank" rel="noreferrer">{s.shows}</a><span className="block text-mist">{s.artist}. {l ? <a className="underline underline-offset-2" href={l} target="_blank" rel="noreferrer">{s.license}</a> : s.license}</span></p></li>) })}</ul>
      <h2 className="mt-14">Data</h2>
      <dl className="mt-4">{DATA.map(([k, v, u]) => <div key={k} className="grid gap-x-6 border-b border-line py-3 sm:grid-cols-[17rem_1fr]"><dt className="text-mist">{k}</dt><dd><a className="link" href={u} target="_blank" rel="noreferrer">{v}</a></dd></div>)}</dl>
    </div>
  )
}
