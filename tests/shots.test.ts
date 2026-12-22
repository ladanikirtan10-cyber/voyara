import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DESTINATIONS } from '../lib/environments'
import { licenseUrl, shot, shotNear } from '../lib/photos'

test('every listed destination has a photograph with its author, licence and source', () => {
  for (const d of DESTINATIONS) {
    const s = shot(d.slug)
    expect(s, d.slug).toBeTruthy()
    expect(existsSync(`public${s!.src}`), d.slug).toBe(true)
    expect(s!.artist.trim(), d.slug).not.toBe('')
    expect(s!.artist, d.slug).not.toMatch(/[<>]/)
    expect(s!.page, d.slug).toMatch(/^https:\/\/commons\.wikimedia\.org\//)
    if (/^CC/.test(s!.license)) expect(licenseUrl(s!.license), s!.license).toMatch(/^https:\/\/creativecommons\.org\//)
  }
})
test('a trip only borrows a photograph of the place it is in', () => {
  expect(shotNear({ lat: 35.01, lng: 135.77, country: 'JP' })?.src).toContain('kyoto')
  expect(shotNear({ lat: 47.56, lng: 13.65, country: 'AT' })).toBeUndefined() // Hallstatt: nothing rather than a wrong place
})
