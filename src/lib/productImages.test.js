import { describe, expect, it } from 'vitest'
import { getCardImage, getGalleryImages } from './productImages'

const productWithColors = {
  product_variants: [
    { color: 'Black' },
    { color: 'Bone' },
  ],
  product_images: [
    { url: 'all', color: null, position: 4 },
    { url: 'bone', color: 'Bone', position: 3 },
    { url: 'black-later', color: 'Black', position: 2 },
    { url: 'black-first', color: 'Black', position: 1 },
  ],
}

describe('product image helpers', () => {
  it('chooses the lowest-position image for a card', () => {
    expect(getCardImage(productWithColors)).toEqual({
      url: 'black-first',
      color: 'Black',
      position: 1,
    })
    expect(getCardImage({ product_images: [] })).toBeNull()
  })

  it('shows selected-color photos followed by untagged photos in position order', () => {
    expect(getGalleryImages(productWithColors, 'Black').map(({ url }) => url))
      .toEqual(['black-first', 'black-later', 'all'])
  })

  it('falls back to all photos when the selected color has no tagged photos', () => {
    expect(getGalleryImages(productWithColors, 'Green').map(({ url }) => url))
      .toEqual(['black-first', 'black-later', 'bone', 'all'])
  })

  it('shows all photos when the product has no color variants', () => {
    expect(getGalleryImages({
      ...productWithColors,
      product_variants: [],
    }, 'Black').map(({ url }) => url))
      .toEqual(['black-first', 'black-later', 'bone', 'all'])
  })

  it('shows all photos when the product has only one color', () => {
    expect(getGalleryImages({
      ...productWithColors,
      product_variants: [{ color: 'Black' }],
    }, 'Black').map(({ url }) => url))
      .toEqual(['black-first', 'black-later', 'bone', 'all'])
  })

  it('supports only untagged photos and matches colors ignoring case and spaces', () => {
    const onlyUntagged = {
      product_variants: productWithColors.product_variants,
      product_images: [
        { url: 'untagged', color: null, position: 1 },
        { url: 'blank', color: '  ', position: 2 },
      ],
    }
    expect(getGalleryImages(onlyUntagged, 'Black').map(({ url }) => url))
      .toEqual(['untagged', 'blank'])
    expect(getGalleryImages({
      product_variants: [{ color: '  Dark   Blue ' }, { color: 'Bone' }],
      product_images: [
        { url: 'blue', color: 'dark blue', position: 2 },
        { url: 'all', color: null, position: 1 },
      ],
    }, ' DARK Blue ').map(({ url }) => url))
      .toEqual(['blue', 'all'])
  })

  it('returns an empty list when there are no photos', () => {
    expect(getGalleryImages({ product_variants: [{ color: 'Black' }], product_images: [] }, 'Black'))
      .toEqual([])
  })
})
