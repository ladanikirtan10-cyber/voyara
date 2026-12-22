import { describe, expect, it } from 'vitest'
import { classify, destination, DESTINATIONS, envsOf } from '@/lib/environments'
import { country, findCity, haversineKm, search } from '@/lib/geo'
import { LANDMARKS } from '@/lib/landmarks'
import { SCENES } from '@/lib/scenes'
import { THEMES, themesFor } from '@/lib/themes'

describe('destinations', () => {
  it('has the characteristics asked for, dominant one first', () => {
    const want: Record<string, string> = { maldives: 'Beach,Island,Coastal', bali: 'Beach,Nature,Cultural', switzerland: 'Mountain,Alpine,Nature', tokyo: 'Urban,Cultural', kyoto: 'Historical,Cultural', dubai: 'Urban,Desert', vietnam: 'Coastal,Urban,Historical,Nature' }
    for (const [k, v] of Object.entries(want)) expect(destination(k)!.tags.join(), k).toBe(v)
    expect(['maldives', 'switzerland', 'tokyo', 'kyoto', 'iceland', 'sahara'].map((s) => envsOf(destination(s)!.tags)[0])).toEqual(['coast', 'mountain', 'urban', 'heritage', 'nature', 'desert'])
  })
  it('points at real places with a real town to plan from and landmarks to see', () => {
    for (const d of DESTINATIONS) {
      expect(country(d.country), d.slug).toBeTruthy()
      const base = findCity(d.base, d.country)
      expect(base?.name, d.slug).toBeTruthy()
      if (d.reach < 300 && d.slug !== 'nepal') expect(haversineKm(base!, d), d.slug).toBeLessThan(80)
      expect(LANDMARKS.some((l) => l.country === d.country && haversineKm(l, d) < d.reach), d.slug).toBe(true)
    }
  })
  it('can be searched for', () => {
    expect(search('dolomites')[0].href).toBe('/destination/dolomites')
    expect(search('maldives').filter((h) => h.name === 'Maldives')).toHaveLength(1)
  })
})

// Counts measured from OpenStreetMap on 22 December 2026.
describe('classifying unlisted places from map data', () => {
  it.each([
    ['Zermatt', { beaches: 2, peaks: 447, top: 4634, historic: 4, waterfalls: 38, reserves: 3, population: 6629 }, 'mountain'],
    ['Malé', { beaches: 180, islands: 70, historic: 1, population: 103693 }, 'coast'],
    ['Tokyo', { beaches: 13, islands: 111, peaks: 20, top: 121.8, historic: 158, waterfalls: 30, reserves: 17, population: 8336599 }, 'urban'],
    ['Doha', { beaches: 87, islands: 14, historic: 3, population: 344939 }, 'urban'],
    ['Honolulu', { beaches: 103, islands: 31, peaks: 46, top: 960, historic: 26, waterfalls: 24, population: 371657 }, 'coast'],
    ['Erg Chebbi', { peaks: 13, top: 845, sandShare: 0.147 }, 'desert'],
    ['Machu Picchu', { peaks: 19, top: 5473, historic: 11, waterfalls: 17, category: 'history' }, 'mountain'],
    ['nothing mapped', {}, 'nature'],
  ])('%s', (_n, s, env) => expect(envsOf(classify(s))[0]).toBe(env))
  it('does not call an inland or lakeside city a beach', () => expect(classify({ beaches: 5, islands: 76, historic: 1470, population: 2138551 })).not.toContain('Beach'))
})

it('gives every environment its own scene and its own places to look for', () => {
  const envs = ['coast', 'mountain', 'urban', 'heritage', 'nature', 'desert'] as const
  expect(new Set(envs.map((e) => JSON.stringify(SCENES[e]))).size).toBe(6)
  expect(new Set(envs.map((e) => themesFor([e]).join())).size).toBe(6)
  for (const e of envs) for (const t of themesFor([e])) expect(THEMES[t].tags.length).toBeGreaterThan(0)
})
it('never schedules places that need a multi-day trek', () => {
  expect(LANDMARKS.filter((l) => l.viewOnly).map((l) => l.slug).sort()).toEqual(['everest', 'tengboche'])
})
