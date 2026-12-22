import { DESTINATIONS } from './environments'
import data from './photos.json'
import type { LatLng } from './types'

/** One photograph per listed destination, served from our own files. `shows` says exactly what is in the picture. */
export type Shot = { src: string; shows: string; artist: string; license: string; page: string }
const ALL = data as Record<string, Omit<Shot, 'src'>>
export const shot = (slug: string): Shot | undefined => ALL[slug] && { src: `/photos/${slug}.jpg`, ...ALL[slug] }
export const SHOTS = Object.keys(ALL)

/** The photograph of the listed destination a place belongs to, if it belongs to one. */
export function shotNear(at: LatLng & { country: string }) {
  const km = (d: LatLng) => Math.hypot((d.lat - at.lat) * 111, (d.lng - at.lng) * 111 * Math.cos((at.lat * Math.PI) / 180))
  const d = DESTINATIONS.filter((x) => x.country === at.country && km(x) <= x.reach).sort((a, b) => km(a) - km(b))[0]
  return d && shot(d.slug)
}

/** Creative Commons asks for a link to the licence itself: "CC BY-SA 4.0" names its own address. */
export function licenseUrl(name: string) {
  if (/^CC0/.test(name)) return 'https://creativecommons.org/publicdomain/zero/1.0/'
  const m = name.match(/^CC (BY(?:-SA)?) (\d\.\d)(?: (\w\w))?$/)
  return m ? `https://creativecommons.org/licenses/${m[1].toLowerCase()}/${m[2]}/${m[3] ? `${m[3]}/` : ''}` : undefined
}
