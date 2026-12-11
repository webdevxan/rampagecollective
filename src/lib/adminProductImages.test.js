import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const state = {
    rows: [],
    error: null,
    removedPaths: [],
  }
  const query = {
    select: vi.fn(() => query),
    in: vi.fn(() => Promise.resolve({ data: state.rows, error: state.error })),
  }
  const client = {
    from: vi.fn(() => query),
    storage: {
      from: vi.fn(() => ({
        remove: vi.fn(async (paths) => {
          state.removedPaths.push(...paths)
          return { error: null }
        }),
      })),
    },
  }
  return { client, query, state }
})

vi.mock('./supabase', () => ({ supabase: mocks.client }))

import {
  getProductImageStoragePath,
  removeUnreferencedProductImagePaths,
} from './adminProductImages'

describe('product image storage paths', () => {
  beforeEach(() => {
    mocks.state.rows = []
    mocks.state.error = null
    mocks.state.removedPaths = []
    mocks.query.in.mockClear()
  })

  it('extracts image paths only from this product folder in the public bucket', () => {
    const url = 'https://project.supabase.co/storage/v1/object/public/product-images/products/product-1/photo.webp'

    expect(getProductImageStoragePath(url, 'product-1'))
      .toBe('products/product-1/photo.webp')
    expect(getProductImageStoragePath(url, 'product-2')).toBeNull()
    expect(getProductImageStoragePath('https://cdn.example.com/photo.webp', 'product-1')).toBeNull()
  })

  it('removes only safe paths not referenced by any product image row', async () => {
    mocks.state.rows = [{ storage_path: 'products/product-1/used.webp' }]

    await removeUnreferencedProductImagePaths('product-1', [
      'products/product-1/used.webp',
      'products/product-1/unused.webp',
      'products/product-2/other.webp',
    ])

    expect(mocks.query.in).toHaveBeenCalledWith('storage_path', [
      'products/product-1/used.webp',
      'products/product-1/unused.webp',
    ])
    expect(mocks.state.removedPaths).toEqual(['products/product-1/unused.webp'])
  })

  it('does not remove files when references could not be verified', async () => {
    mocks.state.rows = null

    await expect(removeUnreferencedProductImagePaths('product-1', [
      'products/product-1/photo.webp',
    ])).rejects.toThrow('Could not verify whether product photo files are still in use.')
    expect(mocks.state.removedPaths).toEqual([])
  })
})
