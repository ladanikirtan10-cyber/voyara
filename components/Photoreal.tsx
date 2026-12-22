'use client'
import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '@/lib/client'

/** Google Photorealistic 3D Tiles in CesiumJS. Only mounted when a tiles key exists. */
export default function Photoreal({ apiKey, lat, lng, range, className }: { apiKey: string; lat: number; lng: number; range: number; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let viewer: any, gone = false
    const w = window as any
    w.CESIUM_BASE_URL = '/cesium'
    const load = w.Cesium ? Promise.resolve() : new Promise<void>((ok, no) => {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/cesium/Widgets/widgets.css' }))
      document.head.append(Object.assign(document.createElement('script'), { src: '/cesium/Cesium.js', onload: () => ok(), onerror: no }))
    })
    load.then(async () => {
      if (gone) return
      const C = w.Cesium
      viewer = new C.Viewer(box.current, { globe: false, baseLayerPicker: false, geocoder: false, homeButton: false, sceneModePicker: false, navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false, infoBox: false, selectionIndicator: false })
      const tiles = await C.Cesium3DTileset.fromUrl(`https://tile.googleapis.com/v1/3dtiles/root.json?key=${encodeURIComponent(apiKey)}`, { showCreditsOnScreen: true })
      if (gone) return
      viewer.scene.primitives.add(tiles)
      const target = new C.BoundingSphere(C.Cartesian3.fromDegrees(lng, lat, 60), 1)
      viewer.camera.setView({ destination: C.Cartesian3.fromDegrees(lng, lat, 2_500_000) })
      viewer.camera.flyToBoundingSphere(target, { duration: reducedMotion() ? 0 : 6, offset: new C.HeadingPitchRange(0.5, -0.5, range) })
    }).catch(() => setError('Google 3D tiles did not load. The key may be missing the Map Tiles API or block this site.'))
    return () => { gone = true; viewer?.destroy() }
  }, [apiKey, lat, lng, range])
  return <div className={`relative ${className ?? ''}`}><div ref={box} className="absolute inset-0" />{error && <p role="alert" className="absolute inset-0 grid place-items-center bg-panel p-8 text-center">{error}</p>}</div>
}
