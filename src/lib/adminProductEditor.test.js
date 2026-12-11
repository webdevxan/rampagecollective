import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => {
  const calls = []
  const client = {
    from: vi.fn((table) => {
      const query = {
        pendingRows: [],
        pendingRow: null,
        upsert(rows, options) {
          calls.push({ type: 'upsert', table, rows, options })
          this.pendingRows = rows
          return this
        },
        update(row) {
          calls.push({ type: 'update', table, row })
          this.pendingRow = row
          return this
        },
        eq(field, value) {
          calls.push({ type: 'eq', table, field, value })
          return this
        },
        select() {
          return this
        },
        maybeSingle() {
          return Promise.resolve({ data: this.pendingRow, error: null })
        },
        then(resolve, reject) {
          return Promise.resolve({ data: this.pendingRows, error: null }).then(resolve, reject)
        },
      }
      return query
    }),
  }
  return { calls, client }
})

vi.mock('./supabase', () => ({ supabase: mocks.client }))

import { saveProductImages } from './adminProductEditor'

describe('saveProductImages', () => {
  beforeEach(() => {
    mocks.calls.length = 0
    mocks.client.from.mockClear()
  })

  it('inserts new photos in one upsert and updates existing photos separately', async () => {
    const newRow = {
      id: 'new-id',
      product_id: 'product-id',
      url: 'https://example.test/new.webp',
      storage_path: 'products/product-id/new.webp',
      position: 2,
      color: null,
      alt_text: null,
    }
    const existingRow = {
      id: 'existing-id',
      product_id: 'product-id',
      url: 'https://example.test/existing.webp',
      storage_path: 'products/product-id/existing.webp',
      position: 1,
      color: 'Black',
      alt_text: 'Existing photo',
    }

    await saveProductImages('product-id', [newRow], [existingRow])

    expect(mocks.calls.filter((call) => call.type === 'upsert')).toEqual([{
      type: 'upsert',
      table: 'product_images',
      rows: [newRow],
      options: { onConflict: 'id', defaultToNull: false },
    }])
    expect(mocks.calls.filter((call) => call.type === 'update')).toEqual([{
      type: 'update',
      table: 'product_images',
      row: existingRow,
    }])
    expect(mocks.calls.filter((call) => call.type === 'eq')).toEqual([
      { type: 'eq', table: 'product_images', field: 'product_id', value: 'product-id' },
      { type: 'eq', table: 'product_images', field: 'id', value: 'existing-id' },
    ])
    expect(mocks.client.from).toHaveBeenCalledTimes(2)
  })
})
