import { describe, expect, it } from 'vitest'
import {
  findOrphanPhotos,
  getDistinctProductColors,
  getRemovedProductImageIds,
  groupPhotosByColor,
  normalizePhotoColor,
  prepareProductImageRows,
  renumberPhotoPositions,
  validateProductImageRows,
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

  it.each(['id', 'product_id', 'url', 'storage_path', 'position', 'color', 'alt_text'])(
    'rejects a photo row missing %s',
    (field) => {
      const row = {
        id: 'photo-id',
        product_id: 'product-id',
        url: 'https://example.test/photo.webp',
        storage_path: 'products/product-id/photo.webp',
        position: 1,
        color: null,
        alt_text: null,
      }
      delete row[field]

      expect(() => validateProductImageRows([row]))
        .toThrow(`Photo 1 is missing its ${field}.`)
    },
  )

  it('assigns a client id to each new photo and keeps existing photo ids', () => {
    const { photos, rows, newRows, existingRows } = prepareProductImageRows('product-id', [
      {
        id: 'existing-id',
        kind: 'existing',
        url: 'https://example.test/existing.webp',
        storagePath: 'products/product-id/existing.webp',
        color: 'Black',
        altText: '',
      },
      {
        kind: 'new',
        url: 'https://example.test/new.webp',
        storagePath: 'products/product-id/new.webp',
        color: null,
        altText: 'New photo',
      },
    ], () => 'generated-id')

    expect(photos.map((photo) => photo.id)).toEqual(['existing-id', 'generated-id'])
    expect(rows.map((row) => row.id)).toEqual(['existing-id', 'generated-id'])
    expect(rows.map((row) => row.position)).toEqual([1, 2])
    expect(newRows.map((row) => row.id)).toEqual(['generated-id'])
    expect(existingRows.map((row) => row.id)).toEqual(['existing-id'])
    expect(rows[0]).toMatchObject({
      product_id: 'product-id',
      color: 'Black',
      alt_text: null,
    })
    expect(rows[1]).toMatchObject({
      product_id: 'product-id',
      color: null,
      alt_text: 'New photo',
    })
  })

  it('computes removed database photo ids without including photos still in the form', () => {
    expect(getRemovedProductImageIds(
      [{ id: 'kept' }, { id: 'removed' }, { id: 'also-removed' }],
      [{ id: 'kept', kind: 'existing' }, { id: 'new-id', kind: 'new' }],
    )).toEqual(['removed', 'also-removed'])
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
