'use client'
import * as maplibregl from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { AERIAL } from '@/lib/aerial'
import { api, reducedMotion } from '@/lib/client'
import type { Env } from '@/lib/environments'
import { type Scene, SCENES } from '@/lib/scenes'
import type { LatLng } from '@/lib/types'
import { Icon, type IconName, iconSvg } from './Icon'

export type Pin = { id: string; name: string; lat: number; lng: number; kind: 'sight' | 'restaurant' | 'hotel' | 'stop'; n?: number; range?: number; named?: boolean } // named = worth a label on the map itself
type Props = {
  center: LatLng; zoom?: number; pitch?: number; bearing?: number; arrive?: boolean // arrive = continue the descent from the globe
  pins?: Pin[]; selected?: string | null; onSelect?: (id: string) => void; line?: [number, number][]; fit?: boolean; className?: string
  flat?: boolean // the planner's conventional map: no 3D switch
  country?: string // adds that country's own aerial photographs, where it publishes them
  env?: Env // which 3D environment to draw; undefined while the place is still being measured
  inset?: { right?: number; bottom?: number; lift?: number } // covered by a panel: the camera moves over, or on a phone the map ends above the sheet; lift keeps the subject above a card
  onMove?: (at: LatLng, km: number) => void // where the traveller has moved to, and roughly how wide the view is
}
maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs')
const COLORS = { sight: '#185a91', restaurant: '#875100', hotel: '#47644f', stop: '#185a91' }
const GLYPH: Record<Pin['kind'], IconName> = { sight: 'camera', restaurant: 'fork', hotel: 'bed', stop: 'pin' }

const v = 'omt', z = (...s: any[]) => ['interpolate', ['linear'], ['zoom'], ...s] as any
const cls = (...c: string[]) => ['in', ['get', 'class'], ['literal', c]] as any
const round = { 'line-cap': 'round', 'line-join': 'round' } as const
const name = ['coalesce', ['get', 'name:en'], ['get', 'name']] as any
const line = (id: string, filter: any, color: string, width: any, extra: object = {}, minzoom = 10) =>
  ({ id, type: 'line' as const, source: v, 'source-layer': 'transportation', minzoom, filter, layout: { ...round, visibility: 'none' as const }, paint: { 'line-color': color, 'line-width': width, ...extra } })
const terrarium = { type: 'raster-dem' as const, tileSize: 256, maxzoom: 14, encoding: 'terrarium' as const, tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] }

const STYLE: StyleSpecification = {
  version: 8, projection: { type: 'globe' }, transition: { duration: 900, delay: 0 },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    [v]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    // The 2016 edition is the one EOX publishes under CC BY 4.0.
    sat: { type: 'raster', tileSize: 256, maxzoom: 14, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'], attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX (modified Copernicus Sentinel data 2016)' },
    dem: { ...terrarium, attribution: '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>' },
    hill: terrarium,
    route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    reefs: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: '© OpenStreetMap contributors' },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#f2f3ee' } },
    { id: 'cover', type: 'fill', source: v, 'source-layer': 'landcover', paint: { 'fill-color': '#d3e4c0' } },
    { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-opacity': 1 } },
    { id: 'parks', type: 'fill', source: v, 'source-layer': 'park', paint: { 'fill-color': '#94c79a', 'fill-opacity': 0.25 }, layout: { visibility: 'none' } },
    { id: 'parks-edge', type: 'line', source: v, 'source-layer': 'park', paint: { 'line-color': '#1c7a3f', 'line-width': 1.5, 'line-opacity': 0.7 }, layout: { visibility: 'none' } },
    { id: 'hills', type: 'hillshade', source: 'hill', paint: { 'hillshade-exaggeration': 0.3 } },
    { id: 'water', type: 'fill', source: v, 'source-layer': 'water', paint: { 'fill-color': '#7dbbd8', 'fill-opacity': 0.35 } },
    { id: 'reefs', type: 'fill', source: 'reefs', paint: { 'fill-color': '#ff8f7a', 'fill-opacity': 0.18 }, layout: { visibility: 'none' } },
    { id: 'reefs-edge', type: 'line', source: 'reefs', paint: { 'line-color': '#ff8f7a', 'line-width': z(10, 1, 15, 2.5), 'line-opacity': 0.9 }, layout: { visibility: 'none' } },
    { id: 'waterway', type: 'line', source: v, 'source-layer': 'waterway', minzoom: 9, paint: { 'line-color': '#7dbbd8', 'line-width': z(9, 0.6, 15, 3), 'line-opacity': 0.8 } },
    { id: 'road-case', type: 'line', source: v, 'source-layer': 'transportation', minzoom: 12, filter: cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'), layout: round, paint: { 'line-color': '#c3ccd4', 'line-opacity': 0, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, 1.6, 14, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 5, 2.6], 18, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 22, 12]] as any } },
    { id: 'roads', type: 'line', source: v, 'source-layer': 'transportation', minzoom: 9, filter: cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'), layout: round, paint: { 'line-color': '#ffffff', 'line-opacity': 0.6, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 9, 0.4, 14, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 3.4, 1.4], 18, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 18, 9]] as any } },
    line('trails', cls('path', 'track'), '#f2c230', z(12, 0.8, 16, 2.4), { 'line-dasharray': [2, 1.4], 'line-opacity': 0.95 }, 12),
    line('rail', cls('rail'), '#7a1f5c', z(9, 1, 15, 2.6), { 'line-opacity': 0.85 }, 9),
    line('transit', cls('transit'), '#c2410c', z(11, 1, 15, 3), { 'line-opacity': 0.75 }, 11),
    line('ferries', cls('ferry'), '#0c7fa0', z(8, 1, 14, 2), { 'line-dasharray': [3, 2] }, 8),
    line('lifts-case', cls('aerialway'), '#ffffff', z(10, 3, 15, 6), {}),
    line('lifts', cls('aerialway'), '#d4351c', z(10, 1.6, 15, 3.4), {}),
    { id: 'borders', type: 'line', source: v, 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': '#687385', 'line-opacity': 0.5, 'line-width': 1 } },
    { id: 'route-case', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#ffffff', 'line-width': 9 } },
    { id: 'route', type: 'line', source: 'route', layout: round, paint: { 'line-color': '#2878c8', 'line-width': 5 } },
    { id: 'buildings', type: 'fill-extrusion', source: v, 'source-layer': 'building', minzoom: 13, filter: ['!=', ['get', 'hide_3d'], true], paint: {
      'fill-extrusion-color': '#e3e6e8', 'fill-extrusion-height': z(13, 0, 14.2, ['coalesce', ['get', 'render_height'], 0]), 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.96, 'fill-extrusion-vertical-gradient': true } },
    ...(['transportation_name', 'water_name', 'place'] as const).map((l) => ({
      id: `label-${l}`, type: 'symbol' as const, source: v, 'source-layer': l, minzoom: l === 'transportation_name' ? 14 : 2,
      layout: { 'text-field': name, 'text-font': [l === 'water_name' ? 'Noto Sans Italic' : 'Noto Sans Regular'], 'text-size': l === 'place' ? (['match', ['get', 'class'], 'country', 15, 'city', 15, 'town', 13, 12] as any) : 11, 'symbol-placement': (l === 'transportation_name' ? 'line' : 'point') as any, 'text-max-width': 8 },
      paint: { 'text-color': '#20252b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
    })),
    { id: 'label-peaks', type: 'symbol', source: v, 'source-layer': 'mountain_peak', minzoom: 9, filter: ['all', ['has', 'name'], ['has', 'ele'], cls('peak', 'volcano')],
      layout: { visibility: 'none', 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 8, 'symbol-sort-key': ['-', ['to-number', ['get', 'ele'], 0]] as any,
        'text-field': ['case', ['has', 'ele'], ['concat', '▲ ', name, '\n', ['to-string', ['round', ['to-number', ['get', 'ele'], 0]]], ' m'], ['concat', '▲ ', name]] as any },
      paint: { 'text-color': '#20252b', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } },
  ],
}
const OPTIONAL: Record<Scene['show'][number], string[]> = { trails: ['trails'], lifts: ['lifts-case', 'lifts'], transit: ['transit'], parks: ['parks', 'parks-edge'], peaks: ['label-peaks'], reefs: ['reefs', 'reefs-edge'], ferries: ['ferries'], lots: ['road-case'] }

/** Paints a scene over the running map; MapLibre fades the colours, so nothing jumps. */
function paint(m: maplibregl.Map, s: Scene, sat: boolean, env?: Env, country?: string) {
  const set = (l: string, p: string, val: any) => m.setPaintProperty(l, p as any, val)
  const show = (l: string, on: boolean) => m.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none')
  set('bg', 'background-color', sat ? s.behind : s.land)
  set('cover', 'fill-color', ['match', ['get', 'class'], 'wood', s.wood, 'sand', s.sand, 'rock', s.rock, 'ice', s.ice, ['grass', 'farmland'], s.grass, 'wetland', s.wood, s.land])
  show('sat', sat); show('cover', !sat)
  const photo = sat && !!m.getLayer('aerial')
  if (m.getLayer('aerial')) show('aerial', sat)
  // Over sharp photographs the mapped shapes turn to glass, so real roofs and streets stay visible. In cities of towers
  // that only blurs the view, so there they stay solid.
  set('buildings', 'fill-extrusion-opacity', photo && !AERIAL[country!]?.solid ? 0.5 : 0.96)
  set('sat', 'raster-saturation', s.sat.saturation); set('sat', 'raster-contrast', s.sat.contrast); set('sat', 'raster-brightness-min', s.sat.min); set('sat', 'raster-brightness-max', s.sat.max)
  set('water', 'fill-color', s.water); set('water', 'fill-opacity', sat ? s.waterOverSat : 1); set('waterway', 'line-color', s.water)
  set('hills', 'hillshade-shadow-color', s.relief.shadow); set('hills', 'hillshade-highlight-color', s.relief.highlight); set('hills', 'hillshade-exaggeration', s.relief.strength)
  set('parks', 'fill-color', s.park); set('parks', 'fill-opacity', photo ? 0 : sat ? 0.12 : 0.5)
  set('buildings', 'fill-extrusion-color', ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 5], 0, s.building[0], 40, s.building[1], 150, s.building[2], 400, s.building[3]])
  set('trails', 'line-color', env === 'heritage' ? '#a8611c' : '#f2c230')
  set('roads', 'line-opacity', photo ? 0.3 : sat ? 0.6 : 1); set('road-case', 'line-opacity', sat ? 0 : 1)
  for (const [k, ids] of Object.entries(OPTIONAL)) for (const id of ids) show(id, s.show.includes(k as any) || (k === 'lots' && !sat))
  show('rail', true)
  m.setSky({ 'sky-color': s.light.sky, 'horizon-color': s.light.horizon, 'fog-color': s.light.fog, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': s.light.ground, 'atmosphere-blend': z(0, 1, 6, 0.7, 12, 0) })
  m.setLight({ anchor: 'map', color: s.sun.color, intensity: s.sun.intensity, position: s.sun.position })
}

export default function MapView(p: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map>(null)
  const scene = SCENES[p.flat ? 'plain' : p.env ?? 'plain']
  const [ready, setReady] = useState(false)
  const [solid, setSolid] = useState(!p.flat) // 3D view or conventional map
  const [ground, setGround] = useState<boolean | null>(null) // the traveller's own choice of imagery, if they made one
  const [status, setStatus] = useState<'loading' | 'ready' | 'imagery' | 'offline'>('loading')
  const [height, setHeight] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const pinRef = useRef(new Map<string, maplibregl.Marker>())
  const cb = useRef(p); cb.current = p
  const zoom = p.zoom ?? 13
  const arriving = useRef(false)
  const [layers, setLayers] = useState(false)
  const pad = { top: 0, left: 0, right: p.inset?.right ?? 0, bottom: 0 } // vertical padding leaves part of the scene undrawn
  const sat = ground ?? (solid && (scene.base === 'satellite' || (!!p.country && p.country in AERIAL)))

  useEffect(() => {
    let m: maplibregl.Map
    const small = matchMedia('(pointer: coarse)').matches || innerWidth < 768
    try {
      const jump = p.arrive && !reducedMotion()
      m = new maplibregl.Map({
        container: box.current!, style: STYLE, center: [p.center.lng, p.center.lat], zoom: jump ? 3.2 : zoom, pitch: jump ? 0 : p.pitch ?? 0, bearing: jump ? 0 : p.bearing ?? 0, maxPitch: 80,
        attributionControl: { compact: true }, pixelRatio: Math.min(devicePixelRatio, small ? 1.5 : 2), maxTileCacheZoomLevels: small ? 2 : 4, canvasContextAttributes: { antialias: !small },
      })
      m.setPadding(pad)
      arriving.current = !!jump
      if (jump) m.once('load', () => { m.flyTo({ center: [p.center.lng, p.center.lat], zoom, pitch: p.pitch ?? 0, bearing: p.bearing ?? 0, duration: 6000, curve: 1.3, essential: true }); m.once('moveend', () => { arriving.current = false }) })
    } catch { return setFailed(true) }
    // Coarser tiles towards the horizon: a tilted view would otherwise load hundreds.
    m.on('style.load', () => { m.setSourceTileLodParams(small ? 6 : 8, small ? 2 : 3); const a = !p.flat && p.country ? AERIAL[p.country] : undefined; if (a) { m.addSource('aerial', a.source); m.addLayer({ id: 'aerial', type: 'raster', source: 'aerial', minzoom: 11.5, paint: { 'raster-opacity': z(11.5, 0, 12.5, 1), 'raster-fade-duration': 500 } }, 'parks') } setReady(true) })
    if (p.flat) m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    m.addControl(new maplibregl.ScaleControl(), 'bottom-left')
    // Credits stay one tap away instead of covering a phone-sized map.
    m.once('load', () => box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'))
    const bad = new Map<string, number>(); let good = 0
    m.on('error', (e: any) => {
      const id = e.sourceId ?? 'map', n = (bad.get(id) ?? 0) + 1
      bad.set(id, n)
      if (n === 1) console.warn('Map data:', id, e.error?.message)
      if (id === v && !good) setStatus('offline'); else if (id === 'sat' && n > 4) setStatus((s) => (s === 'offline' ? s : 'imagery'))
    })
    m.on('data', (e: any) => { if (e.sourceId === v && e.tile) good++ })
    m.on('idle', () => setStatus((s) => (s === 'loading' ? 'ready' : s)))
    const moved = () => {
      const c = m.getCenter(), b = m.getBounds(), at = { lat: c.lat, lng: c.lng }
      if (!cb.current.flat) { const h = m.getTerrain() ? m.queryTerrainElevation(c) : null; setHeight(h == null ? null : Math.round(h)) }
      cb.current.onMove?.(at, Math.abs(b.getNorth() - b.getSouth()) * 111)
    }
    m.on('moveend', moved); m.on('idle', moved); m.on('moveend', () => tidy(m, pinRef.current)); m.on('zoom', () => tidy(m, pinRef.current))
    map.current = m
    return () => { m.remove(); map.current = null; pinRef.current.clear(); setReady(false) } // frees tiles, workers and the WebGL context
    // Created once per centre; other props are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.center.lat, p.center.lng])

  useEffect(() => { if (map.current && ready) paint(map.current, scene, sat, p.env, p.country) }, [scene, sat, ready, p.env])

  const first = useRef(true)
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    m.setTerrain(solid ? { source: 'dem', exaggeration: 1 } : null)
    m.setLayoutProperty('buildings', 'visibility', solid || p.flat ? 'visible' : 'none')
    if (first.current) { first.current = false; return }
    if (!p.flat) m.easeTo({ pitch: solid ? p.pitch ?? 60 : 0, bearing: solid ? p.bearing ?? 0 : 0, duration: reducedMotion() ? 0 : 900 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solid, ready])

  useEffect(() => { // reef outlines are only fetched for coasts
    if (!ready || p.env !== 'coast' || p.flat) return
    let live = true
    api(`/api/reefs?lat=${p.center.lat}&lng=${p.center.lng}`).then((g) => { if (live) (map.current?.getSource('reefs') as maplibregl.GeoJSONSource)?.setData(g) }, () => {})
    return () => { live = false }
  }, [ready, p.env, p.center.lat, p.center.lng, p.flat])

  const covered = useRef(pad.right)
  useEffect(() => { // a panel opened or closed: slide the subject into the space that is left
    const m = map.current, now = pad.right
    if (!m || !ready || now === covered.current) return
    covered.current = now
    if (now) box.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show') // credits fold into their button beside a panel
    const quick = reducedMotion()
    if (arriving.current) m.flyTo({ center: [p.center.lng, p.center.lat], zoom, pitch: p.pitch ?? 0, bearing: p.bearing ?? 0, padding: pad, duration: 3500, essential: true })
    else m.easeTo({ padding: pad, duration: quick ? 0 : 600 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pad.right, ready])

  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    pinRef.current.forEach((x) => x.remove()); pinRef.current.clear()
    for (const q of p.pins ?? []) {
      const el = document.createElement('button')
      el.setAttribute('aria-label', q.name); el.title = q.name
      const on = q.id === p.selected, named = on || !!q.n || !!q.named
      el.className = `pin${on ? ' on' : ''}${named ? ' named' : ''}`
      el.dataset.label = named ? (on || q.n ? 'always' : 'room') : ''
      el.style.setProperty('--pin', COLORS[q.kind]); el.style.zIndex = on ? '3' : named ? '2' : '1'
      const dot = document.createElement('i'); if (q.n) dot.textContent = String(q.n); else dot.innerHTML = iconSvg(GLYPH[q.kind])
      const text = document.createElement('span'); text.textContent = q.name
      el.append(dot, text)
      el.onclick = (e) => { e.stopPropagation(); cb.current.onSelect?.(q.id) }
      pinRef.current.set(q.id, new maplibregl.Marker({ element: el, anchor: 'left', offset: [-13, 0], opacityWhenCovered: '0.25' }).setLngLat([q.lng, q.lat]).addTo(m))
    }
    tidy(m, pinRef.current)
    if (p.fit && p.pins?.length) {
      const b = new maplibregl.LngLatBounds()
      p.pins.forEach((q) => b.extend([q.lng, q.lat]))
      m.fitBounds(b, { padding: 60, maxZoom: 15, duration: reducedMotion() ? 0 : 900 })
    }
  }, [p.pins, p.selected, ready, p.fit])

  const chosen = useRef(p.selected)
  useEffect(() => {
    const m = map.current, q = p.pins?.find((x) => x.id === p.selected)
    if (chosen.current === p.selected) return // the page opened on it, and its own camera is already there
    chosen.current = p.selected
    if (!q || !m || !ready || p.fit) return
    // Fly to it at a height that suits its size.
    const to = q.range ? Math.min(16.4, Math.log2((40075016 * Math.cos((q.lat * Math.PI) / 180)) / q.range) + 0.6) : Math.max(m.getZoom(), 14.5)
    if (reducedMotion()) m.jumpTo({ center: [q.lng, q.lat], zoom: to, padding: pad }); else m.flyTo({ center: [q.lng, q.lat], zoom: to, padding: pad, offset: [0, 30 - (p.inset?.lift ?? 0)], curve: 1.4, maxDuration: 5000 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.selected, ready])

  useEffect(() => {
    if (!ready) return
    ;(map.current?.getSource('route') as maplibregl.GeoJSONSource)?.setData({ type: 'FeatureCollection', features: p.line?.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p.line } }] : [] })
  }, [p.line, ready])

  const turn = (bearing: number, pitch: number) => { const m = map.current; m?.easeTo({ bearing: m.getBearing() + bearing, pitch: Math.max(0, Math.min(80, m.getPitch() + pitch)), duration: reducedMotion() ? 0 : 400 }) }
  const d = 0.35 / 2 ** Math.max(0, zoom - 10)
  if (failed) return (
    <div className={`flex flex-col bg-panel ${p.className ?? ''}`}>
      <p className="px-4 py-3 text-sm text-mist">This browser cannot draw 3D (WebGL is off), so here is the standard OpenStreetMap map.</p>
      <iframe title="Map" className="min-h-0 w-full flex-1" src={`https://www.openstreetmap.org/export/embed.html?bbox=${[p.center.lng - d * 1.6, p.center.lat - d, p.center.lng + d * 1.6, p.center.lat + d].join('%2C')}&layer=mapnik&marker=${p.center.lat}%2C${p.center.lng}`} />
    </div>
  )
  const legend = solid || sat ? scene.legend : []
  const say = status !== 'ready' && !p.flat && <p role="status" className={`float absolute left-1/2 top-24 z-10 w-max max-w-[85%] -translate-x-1/2 rounded-full! px-4 py-2 text-sm ${status === 'loading' ? 'animate-pulse' : ''}`}>
    {status === 'loading' ? 'Loading terrain and map data' : status === 'imagery' ? 'Satellite imagery is not loading. Terrain and map data still work.' : 'Map data is not loading. Check your connection and reload.'}</p>
  if (p.flat) return (
    <div className={`relative overflow-hidden rounded-[20px] border border-line ${p.className ?? ''}`}>
      <div ref={box} className="absolute! inset-0" />
      <button className="btn btn-quiet btn-small absolute left-3 top-3 z-10 border-white! shadow-(--shadow-lift)" onClick={() => setGround(!sat)}>{sat ? 'Hide satellite' : 'Show satellite'}</button>
    </div>
  )
  const CAMERA: [string, IconName, () => void, boolean?][] = [
    ['Rotate left', 'left', () => turn(-30, 0), true], ['Rotate right', 'right', () => turn(30, 0), true], ['Tilt towards the horizon', 'up', () => turn(0, 12), true], ['Look from above', 'down', () => turn(0, -12), true],
    ['Zoom in', 'plus', () => map.current?.zoomIn()], ['Zoom out', 'minus', () => map.current?.zoomOut()],
  ]
  return (
    <div className={`relative bg-[#dcebf8] ${p.className ?? ''}`}>
      <div ref={box} className="absolute! inset-0" style={{ bottom: p.inset?.bottom || undefined }} />
      <div role="group" aria-label="Map view" className="absolute right-3 top-22 z-10 grid justify-items-end gap-2 transition-[right] duration-500 md:right-[calc(var(--cover,0px)+1.25rem)] md:top-24">
        <button className="round text-sm font-bold" aria-pressed={solid} aria-label="3D view" title={solid ? 'Switch to the flat map' : 'Switch to 3D'} onClick={() => { setSolid(!solid); setGround(null) }}>3D</button>
        <div className="relative">
          <button className="round" aria-expanded={layers} aria-label="Layers" title="Layers" onClick={() => setLayers(!layers)}><Icon name="layers" /></button>
          {layers && <div className="float absolute right-13 top-0 w-60 p-4 text-sm">
            <label className="flex items-center justify-between gap-3 font-semibold">Satellite and aerial photos<input type="checkbox" className="size-5 accent-ocean" checked={sat} onChange={() => setGround(!sat)} /></label>
            {legend.length > 0 && <ul className="mt-3 space-y-1.5 border-t border-line pt-3">{legend.map(([c, l]) => <li key={l} className="flex items-center gap-2.5 text-mist"><span aria-hidden className="h-1 w-6 rounded-full" style={{ background: c }} />{l}</li>)}</ul>}
          </div>}
        </div>
        {/* Fingers do all of this on a touch screen, so there the scene stays clear. */}
        <div role="group" aria-label="Camera" className="float mt-1 hidden overflow-hidden rounded-full! md:grid">{CAMERA.map(([l, g, go, tilt]) => <button key={l} title={l} aria-label={l} disabled={tilt && !solid} className="grid size-11 place-items-center transition-colors enabled:hover:bg-tint enabled:hover:text-sea" onClick={go}><Icon name={g} className="size-4.5" /></button>)}</div>
      </div>
      {!!height && !pad.right && solid && <p className="num pointer-events-none absolute bottom-10 left-2.5 z-10 hidden rounded-full bg-white/90 px-3 py-1 text-xs lg:block">{height.toLocaleString('en')} m above sea level here</p>}
      {say}
    </div>
  )
}

/** Labels give way to one another: a name shows only where it covers no other name, and its dot always stays. */
function tidy(m: maplibregl.Map, pins: Map<string, maplibregl.Marker>) {
  const taken: [number, number, number][] = []
  const all = [...pins.values()].filter((k) => k.getElement().dataset.label).sort((a, b) => +(b.getElement().dataset.label === 'always') - +(a.getElement().dataset.label === 'always'))
  for (const k of all) {
    const el = k.getElement(), q = m.project(k.getLngLat()), wide = 44 + (el.textContent?.length ?? 0) * 7.2
    const free = el.dataset.label === 'always' || taken.every(([x, y, w]) => q.x > x + w || q.x + wide < x || Math.abs(q.y - y) > 34)
    el.classList.toggle('named', free)
    if (free) taken.push([q.x, q.y, wide])
  }
}
