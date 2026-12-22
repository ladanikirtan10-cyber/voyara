import { expect, it } from 'vitest'
import { isArtwork, pickFiles } from '@/lib/providers/wiki'

it('keeps photos of the place and drops other things its article pictures', () => {
  const files = ['File:Stade de France, Olympics 2024.jpg', 'File:Paris hotel (Las Vegas)1.JPG', 'File:Sous la Tour Eiffel 1.jpg', 'File:Eiffel Tower replica.jpg', 'File:Eiffel map.png', 'File:Lead (cropped).jpg']
  expect(pickFiles(files, 'Eiffel_Tower', 'Lead_(cropped).jpg')).toEqual(['File:Lead (cropped).jpg', 'File:Sous la Tour Eiffel 1.jpg'])
})
it('matches accents and needs every word when the name is generic', () => {
  expect(pickFiles(['File:Skogafoss.jpg'], 'Skógafoss')).toHaveLength(1)
  expect(pickFiles(['File:Some bridge.jpg', 'File:Golden bridge.jpg'], 'Golden_Bridge_(Vietnam)')).toEqual(['File:Golden bridge.jpg'])
})
it('recognises artworks from their Commons categories', () => {
  expect(isArtwork('1832 paintings|Paintings of the Colosseum')).toBe(true)
  expect(isArtwork('Exterior of the Colosseum|Taken with Canon EOS')).toBe(false)
})
