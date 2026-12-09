import { describe, expect, it } from 'vitest'
import {
  COLLECTIONS_PAGE_FALLBACKS,
  getCollectionPageState,
  getCollectionsToDisplay,
  selectFeaturedProducts,
} from './storefrontSelectors'

describe('storefront selectors', () => {
  it('uses the static collections when the Supabase result is empty', () => {
    expect(getCollectionsToDisplay([], false, null, COLLECTIONS_PAGE_FALLBACKS))
      .toEqual(COLLECTIONS_PAGE_FALLBACKS)
  })

  it('orders featured products, places null orders last, and limits the result to six', () => {
    const products = [
      { id: 'third', is_featured: true, featured_order: 3, created_at: '2026-01-01' },
      { id: 'first', is_featured: true, featured_order: 1, created_at: '2025-01-01' },
      { id: 'second', is_featured: true, featured_order: 2, created_at: '2025-01-01' },
      { id: 'null-newest', is_featured: true, featured_order: null, created_at: '2026-03-01' },
      { id: 'fourth', is_featured: true, featured_order: 4, created_at: '2025-01-01' },
      { id: 'fifth', is_featured: true, featured_order: 5, created_at: '2025-01-01' },
      { id: 'null-oldest', is_featured: true, featured_order: null, created_at: '2026-02-01' },
      { id: 'not-featured', is_featured: false, featured_order: 0, created_at: '2026-04-01' },
    ]

    expect(selectFeaturedProducts(products).map(({ id }) => id)).toEqual([
      'first',
      'second',
      'third',
      'fourth',
      'fifth',
      'null-newest',
    ])
    expect(selectFeaturedProducts(products)).toHaveLength(6)
  })

  it('selects loading, error, empty, not-found, and product states', () => {
    const collection = { id: 'collection-id' }
    expect(getCollectionPageState({ loading: true, collection: null, products: [] })).toBe('loading')
    expect(getCollectionPageState({ loading: false, error: new Error('failed'), collection, products: [] })).toBe('error')
    expect(getCollectionPageState({ loading: false, collection: null, products: [] })).toBe('not-found')
    expect(getCollectionPageState({ loading: false, collection, products: [] })).toBe('empty')
    expect(getCollectionPageState({ loading: false, collection, products: [{ id: 'product-id' }] })).toBe('products')
  })
})
