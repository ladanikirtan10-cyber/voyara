import type { RasterSourceSpecification } from 'maplibre-gl'

/** National aerial surveys that publish real photographs for anyone to use, without a key. Each covers only its own country;
 *  everywhere else the map keeps the worldwide satellite mosaic. */
type Aerial = { detail: string; solid?: boolean; source: RasterSourceSpecification }
const wmts = (base: string, layer: string, style: string, set: string) => `${base}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=${style}&FORMAT=image/jpeg&TILEMATRIXSET=${set}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`
const a = (detail: string, url: string, maxzoom: number, attribution: string, bounds: [number, number, number, number]): Aerial => ({ detail, source: { type: 'raster', tileSize: 256, minzoom: 11, maxzoom, tiles: [url], attribution, bounds } })
const by = (href: string, name: string) => `Aerial photos <a href="${href}">${name}</a>`
export const AERIAL: Record<string, Aerial> = {
  AT: a('30 cm', 'https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/{z}/{y}/{x}.jpeg', 19, 'Data source: <a href="https://basemap.at">basemap.at</a>', [9.5, 46.35, 17.2, 49.05]),
  CH: a('10 to 25 cm', 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', 19, by('https://www.swisstopo.admin.ch', '© swisstopo'), [5.9, 45.8, 10.55, 47.85]),
  FR: a('20 cm', wmts('https://data.geopf.fr/wmts', 'ORTHOIMAGERY.ORTHOPHOTOS', 'normal', 'PM'), 19, by('https://geoservices.ign.fr', '© IGN'), [-5.3, 41.3, 9.7, 51.15]),
  ES: a('25 to 50 cm', wmts('https://www.ign.es/wmts/pnoa-ma', 'OI.OrthoimageCoverage', 'default', 'GoogleMapsCompatible'), 19, by('https://pnoa.ign.es', 'PNOA, CC-BY 4.0 scne.es'), [-18.3, 27.5, 4.5, 43.9]),
  US: { solid: true, ...a('about 1 m', 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', 16, by('https://www.usgs.gov', 'USGS The National Map'), [-179, 17.5, -64.5, 71.5]) },
  JP: a('20 cm to 1 m', 'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', 18, by('https://maps.gsi.go.jp/development/ichiran.html', 'GSI Japan'), [122.8, 20.3, 154.1, 45.7]),
  NL: a('8 cm', 'https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/{z}/{x}/{y}.jpeg', 19, by('https://www.pdok.nl', 'PDOK, CC BY 4.0'), [3.3, 50.75, 7.23, 53.6]),
}
