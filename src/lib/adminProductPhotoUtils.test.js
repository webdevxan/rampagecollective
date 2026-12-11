import { describe, expect, it } from 'vitest'
import {
  findOrphanPhotos,
  getDistinctProductColors,
  groupPhotosByColor,
  normalizePhotoColor,
  renumberPhotoPositions,
} from './adminProductPhotoUtils'

describe('admin product photo helpers', () => {
  it('normalizes colors case-insensitively while retaining the first variant spelling', () => {
    expect(normalizePhotoColor('  DARK   Blue ')).toBe('dark blue')
    expect(getDistinctProductColors([
      { color: ' Midnight Blue ' },
      { color: 'midnight blue' },
      { color: '  Sand' },
      { color: '' },
    ])).toEqual(['Midnight Blue', 'Sand'])
  })

  it('renumbers photo positions in the provided order', () => {
    expect(renumberPhotoPositions([
      { id: 'b', position: 9 },
      { id: 'a', position: 2 },
    ])).toEqual([
      { id: 'b', position: 1 },
      { id: 'a', position: 2 },
    ])
  })

  it('groups photos by normalized color, including All colors', () => {
    const photos = [
      { id: 'one', color: 'Black' },
      { id: 'two', color: ' black ' },
      { id: 'three', color: null },
    ]
    const groups = groupPhotosByColor(photos)

    expect(groups.get('black')).toEqual(photos.slice(0, 2))
    expect(groups.get('')).toEqual([photos[2]])
  })

  it('detects tagged photos whose colors no longer exist on variants', () => {
    const photos = [
      { id: 'kept', color: ' Sand ' },
      { id: 'orphan', color: 'Midnight Blue' },
      { id: 'all', color: null },
    ]

    expect(findOrphanPhotos(photos, [{ color: 'sand' }])).toEqual([photos[1]])
  })
})
