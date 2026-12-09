import { describe, expect, it } from 'vitest'
import {
  getMembershipDiff,
  renumberRecords,
  slugifyCollection,
} from './adminCatalog'

describe('admin catalog helpers', () => {
  it('creates a normalized collection slug', () => {
    expect(slugifyCollection('  Café / Heavy Hoodie! ')).toBe('cafe-heavy-hoodie')
    expect(slugifyCollection('---')).toBe('')
  })

  it('returns added, removed, and unchanged membership ids', () => {
    expect(getMembershipDiff(['old', 'same'], ['new', 'same'])).toEqual({
      added: ['new'],
      removed: ['old'],
      unchanged: ['same'],
    })
  })

  it('renumbers collection and featured records contiguously from one', () => {
    const records = [{ id: 'a', display_order: 9, featured_order: 4 }, { id: 'b', display_order: 3, featured_order: 8 }]
    expect(renumberRecords(records, 'display_order').map(({ display_order }) => display_order)).toEqual([1, 2])
    expect(renumberRecords(records, 'featured_order').map(({ featured_order }) => featured_order)).toEqual([1, 2])
  })
})
