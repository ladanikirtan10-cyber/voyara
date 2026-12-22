'use client'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { geoContains } from 'd3-geo'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { feature, mesh } from 'topojson-client'
import { reducedMotion } from '@/lib/client'

export type Marker = { id: string; name: string; detail: string; lat: number; lng: number }
export type Focus = { lat: number; lng: number; distance: number; key: string; onArrive?: () => void }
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
const earthFrag = `uniform sampler2D day,night,water,bump; uniform vec3 sun; varying vec2 vUv; varying vec3 vN,vP;
void main(){
  vec3 n=normalize(vN), v=normalize(cameraPosition-vP);
  // Relief: perturb the normal with the slope of the elevation map.
  vec3 e=normalize(cross(vec3(0.,1.,0.),n)), no=cross(n,e); float t=1./2048.;
  float hx=texture2D(bump,vUv+vec2(t,0.)).r-texture2D(bump,vUv-vec2(t,0.)).r;
  float hy=texture2D(bump,vUv+vec2(0.,t)).r-texture2D(bump,vUv-vec2(0.,t)).r;
  vec3 b=normalize(n-(e*hx+no*hy)*1.6);
  float s=dot(n,sun), lit=smoothstep(-.12,.35,s), d=max(dot(b,sun),0.);
  vec3 c=texture2D(day,vUv).rgb; c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.15);
  float w=texture2D(water,vUv).r;
  vec3 col=c*(.12+1.35*d)*lit;
  col+=w*vec3(.75,.85,.9)*pow(max(dot(reflect(-sun,n),v),0.),70.)*.22*lit;
  col+=texture2D(night,vUv).rgb*vec3(1.,.82,.58)*(1.-lit)*1.1;
  float rim=pow(1.-max(dot(n,v),0.),3.2);
  col+=vec3(.28,.55,.85)*rim*(.12+.7*lit);
  gl_FragColor=vec4(col,1.); #include <colorspace_fragment>
}`.replace('; #include', ';\n#include').replace('> }', '>\n}')
const airFrag = `uniform vec3 sun; varying vec3 vN,vP;
void main(){ vec3 v=normalize(cameraPosition-vP); float f=dot(normalize(-vN),v);
  float a=pow(clamp(f*2.6,0.,1.),2.4); float l=smoothstep(-.35,.6,dot(normalize(vN),sun));
  gl_FragColor=vec4(vec3(.32,.62,.95),a*l*.62); }`
const cloudFrag = `uniform sampler2D map; uniform vec3 sun; uniform float opacity; varying vec2 vUv; varying vec3 vN;
void main(){ float l=smoothstep(-.1,.5,dot(normalize(vN),sun)); vec4 c=texture2D(map,vUv); gl_FragColor=vec4(vec3(.98)*l,c.a*c.r*opacity*l); }`

function Earth({ onHover, onPick }: { onHover: (c: [number, number] | null) => void; onPick: (c: [number, number]) => void }) {
  const [day, night, water, bump, clouds] = useLoader(THREE.TextureLoader, ['earth-blue-marble.jpg', 'earth-night.jpg', 'earth-water.png', 'earth-topology.png', 'clouds.png'].map((f) => `/textures/${f}`))
  const sun = useMemo(() => new THREE.Vector3(1, 0.4, 1).normalize(), [])
  const { gl } = useThree()
  const cloudRef = useRef<THREE.Mesh>(null)
  const down = useRef<[number, number]>([0, 0])
  const u = useMemo(() => {
    for (const t of [day, night, clouds]) t.colorSpace = THREE.SRGBColorSpace
    for (const t of [day, night, water, bump, clouds]) t.anisotropy = gl.capabilities.getMaxAnisotropy()
    return { earth: { day: { value: day }, night: { value: night }, water: { value: water }, bump: { value: bump }, sun: { value: sun } }, air: { sun: { value: sun } }, cloud: { map: { value: clouds }, sun: { value: sun }, opacity: { value: 0.8 } } }
  }, [day, night, water, bump, clouds, sun, gl])

  useFrame(({ camera }, dt) => {
    // The sun follows the viewer, offset so the terminator always gives the sphere depth.
    const f = camera.position.clone().normalize(), right = new THREE.Vector3(0, 1, 0).cross(f).normalize()
    sun.copy(f).multiplyScalar(0.95).addScaledVector(right, -0.75).add(new THREE.Vector3(0, 0.35, 0)).normalize()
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
        <sphereGeometry args={[1.09, 96, 96]} />
        <shaderMaterial vertexShader={vert} fragmentShader={airFrag} uniforms={u.air} transparent depthWrite={false} side={THREE.BackSide} blending={THREE.AdditiveBlending} />
      </mesh>
    </>
  )
}

function Stars() {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry(), p: number[] = [], c: number[] = []
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 2600; i++) {
      const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z), b = 0.25 + rnd() ** 4 * 0.75
      p.push(60 * r * Math.cos(a), 60 * z, 60 * r * Math.sin(a)); c.push(b, b, b * 1.05)
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
    return g
  }, [])
  return <points geometry={geo} raycast={() => null}><pointsMaterial size={1.4} sizeAttenuation={false} vertexColors transparent /></points>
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
  const flight = useRef<{ from: THREE.Vector3; to: THREE.Vector3; d0: number; d1: number; t: number; T: number; done?: () => void } | null>(null)
  const touched = useRef(false)
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement)
    Object.assign(c, { enablePan: false, enableDamping: true, dampingFactor: 0.06, minDistance: 1.18, maxDistance: 5, zoomSpeed: 0.6 })
    c.addEventListener('start', () => { touched.current = true; flight.current = null })
    controls.current = c
    return () => c.dispose()
  }, [camera, gl])
  useEffect(() => {
    if (!focus) return
    const from = camera.position.clone().normalize(), to = toVec(focus.lat, focus.lng)
    const T = reducedMotion() ? 0.01 : 1.5 + from.angleTo(to) * 0.9
    flight.current = { from, to, d0: camera.position.length(), d1: focus.distance, t: 0, T, done: focus.onArrive }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key])
  useFrame((_, dt) => {
    const c = controls.current, f = flight.current
    if (!c) return
    // Keep the globe centred in the space the text or side panel leaves free.
    const wide = size.width >= 768
    const want: [number, number] = wide ? [idle ? -size.width * 0.17 : 200, 0] : [0, size.height * (idle ? 0.12 : 0.24)]
    const o = (off.current ??= [...want]), e = Math.min(1, dt * 2.5)
    o[0] += (want[0] - o[0]) * e; o[1] += (want[1] - o[1]) * e
    ;(camera as THREE.PerspectiveCamera).setViewOffset(size.width, size.height, o[0], o[1], size.width, size.height)
    c.rotateSpeed = 0.25 + (camera.position.length() - 1) * 0.25
    if (f) {
      f.t = Math.min(1, f.t + Math.min(dt, 0.05) / f.T)
      const k = f.t < 0.5 ? 4 * f.t ** 3 : 1 - (-2 * f.t + 2) ** 3 / 2
      const angle = f.from.angleTo(f.to), q = new THREE.Quaternion().setFromUnitVectors(f.from, f.to)
      const dir = f.from.clone().applyQuaternion(new THREE.Quaternion().slerp(q, k))
      // Rise over long journeys, then descend: the path an aircraft would take.
      camera.position.copy(dir.multiplyScalar(THREE.MathUtils.lerp(f.d0, f.d1, k) + Math.sin(Math.PI * k) * Math.min(angle * 0.35, 0.8)))
      camera.lookAt(0, 0, 0)
      if (f.t === 1) { flight.current = null; f.done?.() }
    } else if (idle && !touched.current && !reducedMotion()) {
      camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.03)
    }
    c.update()
  })
  return null
}

/** Projects marker coordinates onto DOM buttons so they stay focusable and crisp. */
function Projector({ markers, els }: { markers: Marker[]; els: React.RefObject<Map<string, HTMLElement>> }) {
  const { camera, size } = useThree()
  const pos = useMemo(() => markers.map((m) => [m.id, toVec(m.lat, m.lng, 1.003)] as const), [markers])
  useFrame(() => {
    for (const [id, v] of pos) {
      const el = els.current.get(id)
      if (!el) continue
      const facing = v.dot(camera.position.clone().sub(v))
      const p = v.clone().project(camera)
      el.style.transform = `translate(${((p.x + 1) / 2) * size.width}px, ${((1 - p.y) / 2) * size.height}px)`
      el.style.visibility = facing > 0.12 ? 'visible' : 'hidden'
    }
  })
  return null
}

export default function Globe({ markers, focus, selected, onCountry, onMarker, renderPreview }: {
  markers: Marker[]; focus: Focus | null; selected: string | null
  onCountry: (c: CountryRef) => void; onMarker: (id: string) => void; renderPreview: (m: Marker) => React.ReactNode
}) {
  const [topo, setTopo] = useState<{ borders: THREE.BufferGeometry; shapes: { ref: CountryRef; f: any }[] } | null>(null)
  const [hover, setHover] = useState<CountryRef | null>(null)
  const [mark, setMark] = useState<string | null>(null)
  const [webgl, setWebgl] = useState(true)
  const els = useRef(new Map<string, HTMLElement>())
  const last = useRef(0)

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

  if (!webgl) return <div className="grid h-full place-items-center p-8 text-center text-white/80">This browser cannot draw the 3D globe. Search above still takes you to any destination.</div>
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ cursor: hover ? 'pointer' : 'grab', touchAction: 'none' }}>
      <Canvas camera={{ position: toVec(18, 78, 2.9).toArray(), fov: 42, near: 0.01, far: 200 }} dpr={[1, 2]} gl={{ antialias: true }}>
        <Stars />
        <Suspense fallback={null}>
          <Earth onHover={(p) => { const n = performance.now(); if (p && n - last.current < 60) return; last.current = n; setHover(p ? at(p)?.ref ?? null : null) }} onPick={(p) => { const c = at(p); if (c) onCountry(c.ref) }} />
          {topo && <lineSegments geometry={topo.borders} raycast={() => null}><lineBasicMaterial color="#f3ebdd" transparent opacity={0.16} /></lineSegments>}
          {outline && <lineSegments geometry={outline} raycast={() => null}><lineBasicMaterial color="#3cc8c0" /></lineSegments>}
        </Suspense>
        <Rig focus={focus} idle={!selected} />
        <Projector markers={markers} els={els} />
      </Canvas>
      <div className="pointer-events-none absolute inset-0">
        {markers.map((m) => (
          <div key={m.id} ref={(e) => { if (e) els.current.set(m.id, e); else els.current.delete(m.id) }} className="absolute left-0 top-0" style={{ visibility: 'hidden', zIndex: mark === m.id ? 5 : 1 }}>
            <button className="pointer-events-auto absolute -left-3 -top-3 grid size-6 place-items-center rounded-full" aria-label={`${m.name}, ${m.detail}`}
              onMouseEnter={() => setMark(m.id)} onMouseLeave={() => setMark(null)} onFocus={() => setMark(m.id)} onBlur={() => setMark(null)} onClick={() => onMarker(m.id)}>
              <span className="block size-2 rounded-full bg-white ring-2 ring-black/50 transition-transform" style={mark === m.id ? { transform: 'scale(1.7)', background: '#3cc8c0' } : undefined} />
            </button>
            {mark === m.id && <div className="absolute bottom-4 left-0 w-56 -translate-x-1/2">{renderPreview(m)}</div>}
          </div>
        ))}
      </div>
      {hover && !selected && !mark && <p className="pointer-events-none absolute inset-x-0 bottom-8 hidden text-center font-place text-2xl text-white md:block">{hover.name}</p>}
    </div>
  )
}
