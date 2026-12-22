// Cesium and MapLibre load workers/assets by URL at runtime; serve them from /public.
import { cpSync, existsSync } from 'node:fs'
const cesium = 'node_modules/cesium/Build/Cesium', ml = 'node_modules/maplibre-gl/dist'
if (existsSync(cesium)) cpSync(cesium, 'public/cesium', { recursive: true })
for (const f of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) if (existsSync(`${ml}/${f}`)) cpSync(`${ml}/${f}`, `public/maplibre/${f}`)
