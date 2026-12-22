'use client'
import * as maplibregl from 'maplibre-gl'
import type { StyleSpecification } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '@/lib/client'

export type Pin = { id: string; name: string; lat: number; lng: number; kind: 'sight' | 'restaurant' | 'hotel' | 'stop'; n?: number }
type Props = {
  center: { lat: number; lng: number }; zoom?: number; pitch?: number; bearing?: number; arrive?: boolean // arrive = continue the descent from the globe
  pins?: Pin[]; selected?: string | null; onSelect?: (id: string) => void; line?: [number, number][]; fit?: boolean; className?: string; flat?: boolean
}
maplibregl.setWorkerUrl('/maplibre/maplibre-gl-worker.mjs')
const COLORS = { sight: '#3cc8c0', restaurant: '#e6b566', hotel: '#b9a5ec', stop: '#3cc8c0' }

const v = 'omt', z = (...s: number[]) => ['interpolate', ['linear'], ['zoom'], ...s] as any
const STYLE: StyleSpecification = {
  version: 8, projection: { type: 'globe' },
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    [v]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    // The 2016 edition is the one EOX publishes under CC BY 4.0.
    sat: { type: 'raster', tileSize: 256, maxzoom: 14, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg'], attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX (modified Copernicus Sentinel data 2016)' },
    dem: { type: 'raster-dem', tileSize: 256, maxzoom: 14, encoding: 'terrarium', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], attribution: '<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a>' },
    hill: { type: 'raster-dem', tileSize: 256, maxzoom: 14, encoding: 'terrarium', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'] },
    route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
  },
  terrain: { source: 'dem', exaggeration: 1 },
  sky: { 'sky-color': '#1b3350', 'horizon-color': '#6d8ba6', 'fog-color': '#1b2a40', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8, 'atmosphere-blend': z(0, 1, 6, 0.6, 12, 0.1) },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#16233a' } },
    { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-opacity': 1, 'raster-saturation': -0.1 } },
    { id: 'hills', type: 'hillshade', source: 'hill', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#050a14', 'hillshade-highlight-color': '#8fa6bf' } },
    { id: 'green', type: 'fill', source: v, 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]], paint: { 'fill-color': '#1d3a37', 'fill-opacity': 0.6 }, layout: { visibility: 'none' } },
    { id: 'water', type: 'fill', source: v, 'source-layer': 'water', paint: { 'fill-color': '#0b2b40', 'fill-opacity': 0.6 } },
    { id: 'roads', type: 'line', source: v, 'source-layer': 'transportation', minzoom: 9, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']]], layout: { 'line-cap': 'round' }, paint: { 'line-color': ['match', ['get', 'class'], ['motorway', 'trunk'], '#c9b48a', '#8d9bb0'], 'line-opacity': 0.55, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 9, 0.4, 14, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 3, 1], 18, ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 18, 8]] as any } },
    { id: 'rail', type: 'line', source: v, 'source-layer': 'transportation', minzoom: 11, filter: ['==', ['get', 'class'], 'rail'], paint: { 'line-color': '#a3afc0', 'line-width': 1, 'line-dasharray': [3, 2], 'line-opacity': 0.5 } },
    { id: 'borders', type: 'line', source: v, 'source-layer': 'boundary', filter: ['==', ['get', 'admin_level'], 2], paint: { 'line-color': '#f3ebdd', 'line-opacity': 0.4, 'line-width': 1 } },
    { id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#06201f', 'line-width': 9 } },
    { id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3cc8c0', 'line-width': 5 } },
    { id: 'buildings', type: 'fill-extrusion', source: v, 'source-layer': 'building', minzoom: 13, filter: ['!=', ['get', 'hide_3d'], true], paint: {
      'fill-extrusion-color': ['interpolate', ['linear'], ['get', 'render_height'], 0, '#46566f', 40, '#8794a8', 150, '#d8cfbf', 400, '#fff4df'], 'fill-extrusion-height': z(13, 0, 14.5, ['get', 'render_height'] as any), 'fill-extrusion-base': ['get', 'render_min_height'], 'fill-extrusion-opacity': 0.92, 'fill-extrusion-vertical-gradient': true } },
    ...(['transportation_name', 'water_name', 'mountain_peak', 'place'] as const).map((l) => ({
      id: `label-${l}`, type: 'symbol' as const, source: v, 'source-layer': l, minzoom: l === 'transportation_name' ? 14 : l === 'mountain_peak' ? 9 : 2,
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']] as any, 'text-font': [l === 'water_name' ? 'Noto Sans Italic' : 'Noto Sans Regular'], 'text-size': l === 'place' ? (['match', ['get', 'class'], 'country', 15, 'city', 14, 'town', 12, 11] as any) : 11, 'symbol-placement': (l === 'transportation_name' ? 'line' : 'point') as any, 'text-max-width': 8 },
      paint: { 'text-color': l === 'water_name' ? '#9cc7da' : '#f3ebdd', 'text-halo-color': '#0a1220', 'text-halo-width': 1.4 },
    })),
  ],
}

export default function MapView(p: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map>(null)
  const [ready, setReady] = useState(false)
  const [sat, setSat] = useState(!p.flat)
  const [failed, setFailed] = useState(false)
  const pinRef = useRef(new Map<string, maplibregl.Marker>())
  const cb = useRef(p.onSelect); cb.current = p.onSelect
  const zoom = p.zoom ?? 13

  useEffect(() => {
    let m: maplibregl.Map
    try {
      const jump = p.arrive && !reducedMotion()
      m = new maplibregl.Map({ container: box.current!, style: STYLE, center: [p.center.lng, p.center.lat], zoom: jump ? 3.2 : zoom, pitch: jump ? 0 : p.pitch ?? 0, bearing: jump ? 0 : p.bearing ?? 0, maxPitch: 80, attributionControl: { compact: true } })
      if (jump) m.once('load', () => m.flyTo({ center: [p.center.lng, p.center.lat], zoom, pitch: p.pitch ?? 0, bearing: p.bearing ?? 0, duration: 6000, curve: 1.3, essential: true }))
    } catch { return setFailed(true) }
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    m.addControl(new maplibregl.ScaleControl(), 'bottom-left')
    m.on('style.load', () => setReady(true))
    let shown = false
    m.on('error', (e: any) => { if (!shown) console.warn('Map data:', e.error?.message); shown = true })
    map.current = m
    return () => { m.remove(); map.current = null; pinRef.current.clear(); setReady(false) }
    // Created once per centre; other props are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.center.lat, p.center.lng])

  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    m.setLayoutProperty('sat', 'visibility', sat ? 'visible' : 'none')
    m.setLayoutProperty('green', 'visibility', sat ? 'none' : 'visible')
    m.setPaintProperty('water', 'fill-opacity', sat ? 0.45 : 1)
  }, [sat, ready])

  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    pinRef.current.forEach((x) => x.remove()); pinRef.current.clear()
    for (const q of p.pins ?? []) {
      const el = document.createElement('button')
      el.setAttribute('aria-label', q.name); el.title = q.name
      const on = q.id === p.selected
      el.style.cssText = `width:${q.n ? 28 : on ? 22 : 16}px;height:${q.n ? 28 : on ? 22 : 16}px;border-radius:50%;background:${COLORS[q.kind]};color:#06201f;border:${on ? '3px solid #f3ebdd' : '2px solid #0a1220'};font:700 13px var(--font-sans);z-index:${on ? 3 : 1}`
      if (q.n) el.textContent = String(q.n)
      el.onclick = (e) => { e.stopPropagation(); cb.current?.(q.id) }
      pinRef.current.set(q.id, new maplibregl.Marker({ element: el }).setLngLat([q.lng, q.lat]).addTo(m))
    }
    if (p.fit && p.pins?.length) {
      const b = new maplibregl.LngLatBounds()
      p.pins.forEach((q) => b.extend([q.lng, q.lat]))
      m.fitBounds(b, { padding: 60, maxZoom: 15, duration: reducedMotion() ? 0 : 900 })
    }
  }, [p.pins, p.selected, ready, p.fit])

  useEffect(() => {
    const q = p.pins?.find((x) => x.id === p.selected)
    if (q && ready && !p.fit) map.current?.easeTo({ center: [q.lng, q.lat], duration: 800 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.selected, ready])

  useEffect(() => {
    if (!ready) return
    ;(map.current?.getSource('route') as maplibregl.GeoJSONSource)?.setData({ type: 'FeatureCollection', features: p.line?.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p.line } }] : [] })
  }, [p.line, ready])

  if (failed) return <div className={`grid place-items-center bg-deep p-6 text-center text-mist ${p.className}`}>This browser cannot draw the map (WebGL is off).</div>
  return (
    <div className={`relative ${p.className ?? ''}`}>
      <div ref={box} className="absolute! inset-0" />
      <button className="btn btn-quiet btn-small absolute! bottom-10 left-2 z-10 bg-deep!" onClick={() => setSat(!sat)}>{sat ? 'Show street map' : 'Show satellite'}</button>
    </div>
  )
}
