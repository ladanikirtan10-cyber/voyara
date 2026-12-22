import type { LatLng } from './types'

/** What a place is like. Order matters: the first tag is the dominant one and chooses the 3D environment. */
export type Tag = 'Beach' | 'Island' | 'Coastal' | 'Mountain' | 'Alpine' | 'Urban' | 'Historical' | 'Cultural' | 'Nature' | 'Wildlife' | 'Desert'
export type Env = 'coast' | 'mountain' | 'urban' | 'heritage' | 'nature' | 'desert'
const ENV: Record<Tag, Env> = {
  Beach: 'coast', Island: 'coast', Coastal: 'coast', Mountain: 'mountain', Alpine: 'mountain', Urban: 'urban',
  Historical: 'heritage', Cultural: 'heritage', Nature: 'nature', Wildlife: 'nature', Desert: 'desert',
}
/** Dominant environment first, then the secondary ones, without repeats. */
export const envsOf = (tags: Tag[]) => [...new Set(tags.map((t) => ENV[t]))]

export type Destination = LatLng & {
  slug: string; name: string; country: string
  base: string // nearest town to plan from
  view: string // the real spot the camera opens on
  zoom: number; pitch: number; bearing: number
  reach: number // km within which landmarks belong to this destination
  tags: Tag[]
  wiki: string
}

// Real places with real cameras. slug|name|country|base town|opens over|lat|lng|zoom|pitch|bearing|reach km|tags|wikipedia
const ROWS = `
maldives|Maldives|MV|Male|Malé and its neighbouring islands|4.2050|73.5250|12.6|58|15|120|Beach,Island,Coastal|Maldives
bali|Bali|ID|Denpasar|the Bukit Peninsula|-8.7900|115.1500|11.9|60|-20|90|Beach,Nature,Cultural|Bali
phuket|Phuket|TH|Phuket|the west coast beaches|7.8800|98.3100|12|60|60|80|Beach,Island,Nature|Phuket_Province
seychelles|Seychelles|SC|Victoria|Praslin and La Digue|-4.3450|55.7900|12|60|-30|90|Beach,Island,Nature|Seychelles
goa|Goa|IN|Panaji|the mouth of the Mandovi|15.5000|73.7900|12.2|58|20|70|Beach,Coastal,Cultural|Goa
santorini|Santorini|GR|Firá|the caldera|36.4150|25.4100|12.4|64|-60|40|Coastal,Island,Historical|Santorini
vietnam|Vietnam|VN|Hanoi|Hạ Long Bay|20.8900|107.1500|12.2|64|-20|1700|Coastal,Urban,Historical,Nature|Vietnam
switzerland|Switzerland|CH|Lauterbrunnen|the Lauterbrunnen Valley|46.5750|7.9300|12.3|72|160|220|Mountain,Alpine,Nature|Switzerland
nepal|Nepal|NP|Kathmandu|the Khumbu and Mount Everest|27.9300|86.8600|11.9|74|25|200|Mountain,Alpine,Cultural|Nepal
kashmir|Kashmir Valley|IN|Srinagar|Dal Lake and the Zabarwan Range|34.1150|74.8800|12.3|70|80|60|Mountain,Nature,Cultural|Kashmir_Valley
dolomites|Dolomites|IT|Cortina d'Ampezzo|Tre Cime di Lavaredo|46.6100|12.2950|12.9|73|10|60|Mountain,Alpine,Nature|Dolomites
tokyo|Tokyo|JP|Tokyo|Shiba and Tokyo Tower|35.6590|139.7470|14.7|64|-25|60|Urban,Cultural|Tokyo
singapore|Singapore|SG|Singapore|Marina Bay|1.2835|103.8560|14.9|64|35|40|Urban,Coastal|Singapore
dubai|Dubai|AE|Dubai|Downtown Dubai|25.1960|55.2740|14.7|66|-30|60|Urban,Desert|Dubai
new-york|New York City|US|New York City|Midtown Manhattan|40.7520|-73.9830|14.7|66|30|50|Urban,Cultural|New_York_City
kyoto|Kyoto|JP|Kyoto|Higashiyama|34.9980|135.7780|14.4|62|40|50|Historical,Cultural|Kyoto
rome|Rome|IT|Rome|the ancient centre|41.8925|12.4880|15|62|-30|40|Historical,Cultural,Urban|Rome
istanbul|Istanbul|TR|Istanbul|the historic peninsula|41.0100|28.9780|14.7|63|20|50|Historical,Cultural,Urban|Istanbul
jaipur|Jaipur|IN|Jaipur|the walled city|26.9245|75.8260|14.7|62|-15|40|Historical,Cultural|Jaipur
cappadocia|Cappadocia|TR|Göreme|Göreme and the fairy chimneys|38.6490|34.8400|13.3|66|-30|60|Nature,Historical,Cultural|Cappadocia
amazon|Amazon|BR|Manaus|the Meeting of Waters near Manaus|-3.1300|-59.9300|11.6|56|0|120|Nature,Wildlife|Amazon_rainforest
iceland|Iceland|IS|Selfoss|Skógafoss and Eyjafjallajökull|63.5650|-19.5500|12.2|70|-20|320|Nature,Coastal|Iceland
kenya|Kenya|KE|Narok|the Maasai Mara|-1.4500|35.1100|11.8|66|30|330|Wildlife,Nature|Kenya
costa-rica|Costa Rica|CR|La Fortuna|Arenal Volcano|10.4600|-84.7000|12.4|70|-40|160|Nature,Wildlife,Coastal|Costa_Rica
dubai-desert|Dubai Desert|AE|Dubai|the Dubai Desert Conservation Reserve|24.8270|55.6410|12.2|66|-20|45|Desert,Nature,Wildlife|Dubai_Desert_Conservation_Reserve
sahara|Moroccan Sahara|MA|Arfoud|the dunes of Erg Chebbi|31.1500|-3.9900|12.4|70|40|350|Desert,Nature,Cultural|Erg_Chebbi
rajasthan|Thar Desert, Rajasthan|IN|Jaisalmer|the dunes west of Jaisalmer|26.8300|70.5200|12.6|66|70|70|Desert,Historical|Thar_Desert
`
export const DESTINATIONS: Destination[] = ROWS.trim().split('\n').map((r) => {
  const [slug, name, country, base, view, lat, lng, zoom, pitch, bearing, reach, tags, wiki] = r.split('|')
  return { slug, name, country, base, view, lat: +lat, lng: +lng, zoom: +zoom, pitch: +pitch, bearing: +bearing, reach: +reach, tags: tags.split(',') as Tag[], wiki }
})
export const destination = (slug: string) => DESTINATIONS.find((d) => d.slug === slug)
/** A destination that is itself a city, which already has its own page. */
export const isCity = (d: Destination) => d.name === d.base
export const cityScene = (name: string, country: string) => DESTINATIONS.find((d) => isCity(d) && d.name === name && d.country === country)

/** Counts measured from OpenStreetMap in a box around a place, plus GeoNames population. */
export type Signals = { beaches?: number; islands?: number; peaks?: number; top?: number; sandShare?: number; historic?: number; waterfalls?: number; reserves?: number; population?: number; category?: string }

/** Data in, characteristics out: nothing here can be chosen by hand for a place without a curated entry. */
export function classify(s: Signals): Tag[] {
  const pop = s.population ?? 0, top = s.top ?? 0, peaks = s.peaks ?? 0, beaches = s.beaches ?? 0, historic = s.historic ?? 0
  const score: [Tag, number][] = [
    ['Desert', (s.sandShare ?? 0) >= 0.1 ? 3 : 0],
    ['Mountain', peaks >= 15 && top >= 2500 ? 3.5 : peaks >= 15 && top >= 1500 ? 2 : 0],
    // Large cities also have mapped beaches, so there it takes many of them, or an island chain, to lead.
    ['Beach', beaches >= 30 ? (pop < 3e5 || (s.islands ?? 0) >= 20 ? 2.5 : 1.5) : beaches >= 8 && pop < 1e6 ? 1.5 : 0],
    ['Island', beaches >= 30 && (s.islands ?? 0) >= 20 ? 1.4 : 0],
    ['Urban', pop >= 1e6 ? 3.2 : pop >= 3e5 ? 2.2 : pop >= 1e5 ? 0.9 : 0],
    ['Historical', (historic >= 60 ? 2.4 : historic >= 15 ? 1.2 : 0) + (/history|religious/.test(s.category ?? '') ? 2 : 0)],
    ['Nature', (s.waterfalls ?? 0) >= 10 || (s.reserves ?? 0) >= 3 ? 1.3 : 0],
  ]
  const tags = score.filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).map((x) => x[0])
  return tags.length ? tags.slice(0, 4) : [pop >= 2e4 ? 'Urban' : 'Nature']
}
