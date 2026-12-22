'use client'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { geoContains } from 'd3-geo'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { feature, mesh } from 'topojson-client'
import { reducedMotion } from '@/lib/client'

export type Marker = { id: string; name: string; detail: string; lat: number; lng: number; photo?: string }
export type Focus = { lat: number; lng: number; distance: number; key: string; spin?: boolean; onArrive?: () => void }
export type CountryRef = { code: string; name: string; lat: number; lng: number; area: number }

export const toVec = (lat: number, lng: number, r = 1) => {
  const p = THREE.MathUtils.degToRad(90 - lat), t = THREE.MathUtils.degToRad(lng + 180)
  return new THREE.Vector3(-r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t))
}
const toLatLng = (v: THREE.Vector3): [number, number] => {
  const n = v.clone().normalize()
  let lng = THREE.MathUtils.radToDeg(Math.atan2(n.z, -n.x)) - 180
  if (lng < -180) lng += 360
  return [lng, 90 - THREE.MathUtils.radToDeg(Math.acos(n.y))]
}

const vert = `varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`
const earthFrag = `uniform sampler2D day,water,bump; uniform vec3 sun; varying vec2 vUv; varying vec3 vN,vP;
void main(){
  vec3 n=normalize(vN), v=normalize(cameraPosition-vP);
  // Relief: perturb the normal with the slope of the elevation map.
  vec3 e=normalize(cross(vec3(0.,1.,0.),n)), no=cross(n,e); float t=1./2048.;
  float hx=texture2D(bump,vUv+vec2(t,0.)).r-texture2D(bump,vUv-vec2(t,0.)).r;
  float hy=texture2D(bump,vUv+vec2(0.,t)).r-texture2D(bump,vUv-vec2(0.,t)).r;
  vec3 b=normalize(n-(e*hx+no*hy)*1.6);
  float s=dot(n,sun), lit=mix(.34,1.,smoothstep(-.35,.45,s)), d=max(dot(b,sun),0.);
  vec3 c=texture2D(day,vUv).rgb; c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.15);
  float w=texture2D(water,vUv).r;
  // Daylight: the sea is lifted from the near-black of the source mosaic to the blue the eye sees from orbit.
  c=mix(pow(c,vec3(.78))*1.08,c*1.2+vec3(.01,.06,.125),w);
  vec3 col=c*(.34+1.12*d)*lit;
  col+=w*vec3(.75,.85,.9)*pow(max(dot(reflect(-sun,n),v),0.),70.)*.3*lit;
  float rim=pow(1.-max(dot(n,v),0.),3.2);
  col=mix(col,vec3(.62,.82,.98),rim*.85);
  gl_FragColor=vec4(col,1.); #include <colorspace_fragment>
}`.replace('; #include', ';\n#include').replace('> }', '>\n}')
const airFrag = `uniform vec3 sun; varying vec3 vN,vP;
void main(){ vec3 v=normalize(cameraPosition-vP); float f=dot(normalize(-vN),v);
  float a=pow(clamp(f*2.6,0.,1.),2.2);
  gl_FragColor=vec4(mix(vec3(.66,.83,.98),vec3(.93,.97,1.),1.-a),a*.5); }`
const cloudFrag = `uniform sampler2D map; uniform vec3 sun; uniform float opacity; varying vec2 vUv; varying vec3 vN;
void main(){ float l=mix(.55,1.,smoothstep(-.3,.5,dot(normalize(vN),sun))); vec4 c=texture2D(map,vUv); gl_FragColor=vec4(vec3(.98)*l,c.a*c.r*opacity); }`

function Earth({ onHover, onPick }: { onHover: (c: [number, number] | null) => void; onPick: (c: [number, number]) => void }) {
  const [day, water, bump, clouds] = useLoader(THREE.TextureLoader, ['earth-blue-marble.jpg', 'earth-water.png', 'earth-topology.png', 'clouds.png'].map((f) => `/textures/${f}`))
  const sun = useMemo(() => new THREE.Vector3(1, 0.4, 1).normalize(), [])
  const { gl } = useThree()
  const cloudRef = useRef<THREE.Mesh>(null)
  const down = useRef<[number, number]>([0, 0])
  const u = useMemo(() => {
    for (const t of [day, clouds]) t.colorSpace = THREE.SRGBColorSpace
    for (const t of [day, water, bump, clouds]) t.anisotropy = gl.capabilities.getMaxAnisotropy()
    return { earth: { day: { value: day }, water: { value: water }, bump: { value: bump }, sun: { value: sun } }, air: { sun: { value: sun } }, cloud: { map: { value: clouds }, sun: { value: sun }, opacity: { value: 0.8 } } }
  }, [day, water, bump, clouds, sun, gl])

  useFrame(({ camera }, dt) => {
    // The sun stands behind the viewer's shoulder, so the Earth is always seen by day and still has shape.
    const f = camera.position.clone().normalize(), right = new THREE.Vector3(0, 1, 0).cross(f).normalize()
    sun.copy(f).addScaledVector(right, -0.6).add(new THREE.Vector3(0, 0.35, 0)).normalize()
    if (cloudRef.current && !reducedMotion()) cloudRef.current.rotation.y += dt * 0.004
    // Clouds part as the camera descends.
    u.cloud.opacity.value = THREE.MathUtils.smoothstep(camera.position.length(), 1.5, 2.6) * 0.8
  })
  return (
    <>
      <mesh onPointerMove={(e) => onHover(toLatLng(e.point))} onPointerOut={() => onHover(null)} onPointerDown={(e) => { down.current = [e.clientX, e.clientY] }}
        onPointerUp={(e) => { if (Math.hypot(e.clientX - down.current[0], e.clientY - down.current[1]) < 6) onPick(toLatLng(e.point)) }}>
        <sphereGeometry args={[1, 128, 128]} />
        <shaderMaterial vertexShader={vert} fragmentShader={earthFrag} uniforms={u.earth} />
      </mesh>
      <mesh ref={cloudRef} raycast={() => null}>
        <sphereGeometry args={[1.008, 96, 96]} />
        <shaderMaterial vertexShader={vert} fragmentShader={cloudFrag} uniforms={u.cloud} transparent depthWrite={false} />
      </mesh>
      <mesh raycast={() => null}>
        <sphereGeometry args={[1.12, 96, 96]} />
        <shaderMaterial vertexShader={vert} fragmentShader={airFrag} uniforms={u.air} transparent depthWrite={false} side={THREE.BackSide} />
      </mesh>
    </>
  )
}

function lines(geometry: { coordinates: number[][][] | number[][][][] }, r: number) {
  const pts: number[] = []
  const ring = (cs: number[][]) => { for (let i = 1; i < cs.length; i++) { const a = toVec(cs[i - 1][1], cs[i - 1][0], r), b = toVec(cs[i][1], cs[i][0], r); pts.push(a.x, a.y, a.z, b.x, b.y, b.z) } }
  const walk = (x: any) => (typeof x[0][0] === 'number' ? ring(x) : x.forEach(walk))
  walk(geometry.coordinates)
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
}

function Rig({ focus, idle }: { focus: Focus | null; idle: boolean }) {
  const { camera, gl, size } = useThree()
  const off = useRef<[number, number] | null>(null)
  const controls = useRef<OrbitControls>(null)
  const flight = useRef<{ turn?: { lat0: number; lng0: number; lat1: number; lng1: number }; from: THREE.Vector3; to: THREE.Vector3; d0: number; d1: number; t: number; T: number; done?: () => void } | null>(null)
  const touched = useRef(false)
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement)
    Object.assign(c, { enablePan: false, enableDamping: true, dampingFactor: 0.06, minDistance: 1.18, maxDistance: 6, zoomSpeed: 0.6 })
    c.addEventListener('start', () => { touched.current = true; flight.current = null })
    controls.current = c
    return () => c.dispose()
  }, [camera, gl])
  useEffect(() => {
    if (!focus) return
    const from = camera.position.clone().normalize(), to = toVec(focus.lat, focus.lng)
    const T = reducedMotion() ? 0.01 : focus.spin ? 4.2 : 1.5 + from.angleTo(to) * 0.9
    const [lng0, lat0] = toLatLng(from)
    // A spin goes once around before it settles, the way a desk globe does.
    const turn = focus.spin ? { lat0, lng0, lat1: focus.lat, lng1: focus.lng - (focus.lng > lng0 - 180 ? 360 : 0) } : undefined
    touched.current = true
    flight.current = { turn, from, to, d0: camera.position.length(), d1: focus.distance, t: 0, T, done: focus.onArrive }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key])
  useFrame((_, dt) => {
    const c = controls.current, f = flight.current
    if (!c) return
    // Keep the globe centred in the space the text or side panel leaves free.
    const wide = size.width >= 768
    const want: [number, number] = wide ? [idle ? -size.width * 0.225 : 210, idle ? -size.height * 0.05 : -20] : [0, size.height * (idle ? -0.27 : 0.2)]
    const o = (off.current ??= [...want]), e = Math.min(1, dt * 2.5)
    o[0] += (want[0] - o[0]) * e; o[1] += (want[1] - o[1]) * e
    ;(camera as THREE.PerspectiveCamera).setViewOffset(size.width, size.height, o[0], o[1], size.width, size.height)
    c.rotateSpeed = 0.25 + (camera.position.length() - 1) * 0.25
    if (f) {
      f.t = Math.min(1, f.t + Math.min(dt, 0.05) / f.T)
      const k = f.turn ? 1 - (1 - f.t) ** 3 : f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2
      const angle = f.from.angleTo(f.to), q = new THREE.Quaternion().setFromUnitVectors(f.from, f.to)
      const dir = f.turn ? toVec(THREE.MathUtils.lerp(f.turn.lat0, f.turn.lat1, k), THREE.MathUtils.lerp(f.turn.lng0, f.turn.lng1, k)) : f.from.clone().applyQuaternion(new THREE.Quaternion().slerp(q, k))
      // Rise over long journeys, then descend: the path an aircraft would take.
      camera.position.copy(dir.multiplyScalar(THREE.MathUtils.lerp(f.d0, f.d1, k) + (f.turn ? 0 : Math.sin(Math.PI * k) * Math.min(angle * 0.35, 0.8))))
      camera.lookAt(0, 0, 0)
      if (f.t === 1) { flight.current = null; f.done?.() }
    } else if (idle && !touched.current && !reducedMotion()) {
      camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.03)
    }
    c.update()
  })
  return null
}

/** Projects places onto DOM buttons so they stay focusable and crisp, and raises photographs for those facing the traveller. */
function Projector({ markers, els, onFacing }: { markers: Marker[]; els: React.RefObject<Map<string, HTMLElement>>; onFacing: (ids: string[]) => void }) {
  const { camera, size } = useThree()
  const pos = useMemo(() => markers.map((m) => [m.id, toVec(m.lat, m.lng, 1.003), !!m.photo] as const), [markers])
  const next = useRef(0), shown = useRef<string[]>([])
  useFrame(({ clock }) => {
    const wide = size.width >= 768, seen: { id: string; x: number; y: number; d: number }[] = []
    // The point of the screen the globe is centred on.
    const o = new THREE.Vector3().project(camera), cx = ((o.x + 1) / 2) * size.width, cy = ((1 - o.y) / 2) * size.height
    for (const [id, v, photo] of pos) {
      const el = els.current.get(id)
      if (!el) continue
      const facing = v.dot(camera.position.clone().sub(v)) / camera.position.length()
      const p = v.clone().project(camera), x = ((p.x + 1) / 2) * size.width, y = ((1 - p.y) / 2) * size.height
      el.style.transform = `translate(${x}px, ${y}px)`
      el.style.visibility = facing > 0.1 ? 'visible' : 'hidden'
      if (photo && facing > 0.22) seen.push({ id, x, y, d: Math.hypot(x - cx, y - cy) })
    }
    if (clock.elapsedTime < next.current) return
    next.current = clock.elapsedTime + 0.35
    // Nearest to the centre first; a photograph already up keeps its place, so they do not flicker as the globe turns.
    const [w, h] = wide ? [190, 170] : [150, 150], pick: typeof seen = []
    for (const s of seen.map((s) => ({ ...s, d: s.d * (shown.current.includes(s.id) ? 0.6 : 1) })).sort((a, b) => a.d - b.d)) {
      if (pick.length >= (wide ? 3 : 2)) break
      if (s.x < (wide ? size.width * 0.46 : 80) || s.x > size.width - (wide ? 100 : 80) || s.y < (wide ? 230 : size.height * 0.56 + 172) || s.y > size.height - 60) continue
      if (pick.every((q) => Math.abs(q.x - s.x) > w || Math.abs(q.y - s.y) > h)) pick.push(s)
    }
    const ids = pick.map((p) => p.id)
    if (ids.join() !== shown.current.join()) { shown.current = ids; onFacing(ids) }
  })
  return null
}

export default function Globe({ markers, focus, selected, onCountry, onMarker, renderPreview, raise }: {
  markers: Marker[]; focus: Focus | null; selected: string | null; raise?: string | null // the place whose photograph must be up
  onCountry: (c: CountryRef) => void; onMarker: (id: string) => void; renderPreview: (m: Marker) => React.ReactNode
}) {
  const [topo, setTopo] = useState<{ borders: THREE.BufferGeometry; shapes: { ref: CountryRef; f: any }[] } | null>(null)
  const [hover, setHover] = useState<CountryRef | null>(null)
  const [mark, setMark] = useState<string | null>(null)
  const [facing, setFacing] = useState<string[]>([])
  const [webgl, setWebgl] = useState(true)
  const els = useRef(new Map<string, HTMLElement>())
  const last = useRef(0)
  const tall = typeof innerWidth !== 'undefined' && innerWidth < 768

  useEffect(() => {
    try { if (!document.createElement('canvas').getContext('webgl2')) setWebgl(false) } catch { setWebgl(false) }
    Promise.all([fetch('/data/borders.json').then((r) => r.json()), fetch('/data/countries.json').then((r) => r.json())]).then(([t, cs]) => {
      const refs = new Map<string, CountryRef>(cs.map((c: any[]) => [c[0], { code: c[1], name: c[2], lat: c[3], lng: c[4], area: c[5] }]))
      const fs = (feature(t, t.objects.countries) as any).features
      setTopo({ borders: lines(mesh(t, t.objects.countries) as any, 1.0015), shapes: fs.flatMap((f: any) => { const ref = refs.get(f.id); return ref ? [{ ref, f }] : [] }) })
    }).catch(() => {})
  }, [])

  const at = (p: [number, number]) => topo?.shapes.find((s) => geoContains(s.f, p))
  const lit = selected ?? hover?.code
  const outline = useMemo(() => { const s = topo?.shapes.find((x) => x.ref.code === lit); return s ? lines(s.f.geometry, 1.003) : null }, [topo, lit])

  if (!webgl) return <div className="grid h-full place-items-center p-8 text-center text-mist md:pl-[50%]">This browser cannot draw the 3D globe. The search still takes you to any place on Earth.</div>
  return (
    <div className="absolute inset-0 isolate overflow-hidden" style={{ cursor: hover ? 'pointer' : 'grab', touchAction: 'none' }}>
      <Canvas camera={{ position: toVec(16, 84, tall ? 4.3 : 2.72).toArray(), fov: 42, near: 0.01, far: 50 }} dpr={[1, 2]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={null}>
          <Earth onHover={(p) => { const n = performance.now(); if (p && n - last.current < 60) return; last.current = n; setHover(p ? at(p)?.ref ?? null : null) }} onPick={(p) => { const c = at(p); if (c) onCountry(c.ref) }} />
          {topo && <lineSegments geometry={topo.borders} raycast={() => null}><lineBasicMaterial color="#ffffff" transparent opacity={0.3} /></lineSegments>}
          {outline && <lineSegments geometry={outline} raycast={() => null}><lineBasicMaterial color="#ffffff" /></lineSegments>}
        </Suspense>
        <Rig focus={focus} idle={!selected} />
        <Projector markers={markers} els={els} onFacing={setFacing} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0">
        {markers.map((m) => {
          const up = mark === m.id || raise === m.id || (m.photo && !raise && facing.includes(m.id))
          return (
            <div key={m.id} ref={(e) => { if (e) els.current.set(m.id, e); else els.current.delete(m.id) }} className="absolute left-0 top-0" style={{ visibility: 'hidden', zIndex: mark === m.id ? 6 : up ? 5 : 1 }}
              onMouseEnter={() => setMark(m.id)} onMouseLeave={() => setMark(null)}>
              <button className="group pointer-events-auto absolute -left-3.5 -top-3.5 grid size-7 place-items-center rounded-full" aria-label={`${m.name}, ${m.detail}`} onFocus={() => setMark(m.id)} onBlur={() => setMark(null)} onClick={() => onMarker(m.id)}>
                <span className={`block size-3 rounded-full border-2 border-white shadow-[0_1px_5px_rgb(10_30_60/.6)] transition-transform ${up ? 'scale-125 bg-ocean' : 'bg-sea group-hover:scale-125'}`} />
              </button>
              {up && <div className={`rise absolute bottom-3 left-0 w-34 md:w-44 ${m.photo ? 'pointer-events-auto cursor-pointer' : ''}`} onClick={() => onMarker(m.id)}>{renderPreview(m)}</div>}
            </div>
          )
        })}
      </div>
      {hover && !selected && !mark && <p className="float pointer-events-none absolute bottom-7 right-7 hidden px-5 py-2 font-place text-2xl md:block">{hover.name}</p>}
    </div>
  )
}
