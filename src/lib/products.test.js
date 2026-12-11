import { describe, expect, it } from 'vitest'
import {
  formatPrice,
  getEffectivePriceCents,
  getLowestEffectivePriceCents,
  normalizeProductRecord,
  normalizeVariantGroups,
} from './products'
import { getErrorMessage } from './getErrorMessage'

describe('product data helpers', () => {
  it('formats cents as USD currency', () => {
    expect(formatPrice(6500)).toBe('$65.00')
    expect(formatPrice('6599')).toBe('$65.99')
  })

  it('normalizes the RAMPAGE HOODIE product shape from Supabase', () => {
    const product = {
      id: 'abc-123',
      category_id: 'category-123',
      name: 'RAMPAGE HOODIE',
      slug: 'rampage-hoodie',
      short_description: 'Heavyweight fleece hoodie.',
      description: 'Heavyweight fleece hoodie.',
      details: ['Heavyweight fleece'],
      tags: ['hoodie'],
      categories: { name: 'Outerwear', slug: 'outerwear' },
      base_price_cents: 6500,
      compare_at_price_cents: 8000,
      product_images: [
        { url: 'https://cdn.example.com/rampage-hoodie-1.jpg', position: 1 },
        { url: 'https://cdn.example.com/rampage-hoodie-2.jpg', position: 2 },
        { url: 'https://cdn.example.com/rampage-hoodie-3.jpg', position: 3 },
        { url: 'https://cdn.example.com/rampage-hoodie-4.jpg', position: 4 },
      ],
      is_active: true,
      product_variants: [
        { id: 'variant-1', size: 'M', color: 'Black', stock_quantity: 3 },
      ],
    }

    expect(normalizeProductRecord(product)).toMatchObject({
      id: 'abc-123',
      category_id: 'category-123',
      name: 'RAMPAGE HOODIE',
      slug: 'rampage-hoodie',
      categories: { name: 'Outerwear', slug: 'outerwear' },
      base_price_cents: 6500,
      product_images: [
        { url: 'https://cdn.example.com/rampage-hoodie-1.jpg', position: 1 },
        { url: 'https://cdn.example.com/rampage-hoodie-2.jpg', position: 2 },
        { url: 'https://cdn.example.com/rampage-hoodie-3.jpg', position: 3 },
        { url: 'https://cdn.example.com/rampage-hoodie-4.jpg', position: 4 },
      ],
      product_variants: [
        { id: 'variant-1', size: 'M', color: 'Black', stock_quantity: 3 },
      ],
    })
  })

  it('groups product variant sizes and colors', () => {
    const variants = [
      { size: 'S', color: 'Black', sku: 'RH-S-BLK' },
      { size: 'M', color: 'Black', sku: 'RH-M-BLK' },
      { size: 'L', color: 'Black', sku: 'RH-L-BLK' },
      { size: 'M', color: 'Bone', sku: 'RH-M-BNE' },
    ]

    expect(normalizeVariantGroups(variants)).toEqual({
      size: ['S', 'M', 'L'],
      color: ['Black', 'Bone'],
    })
  })

  it('uses the variant override price when present and otherwise uses the product price', () => {
    const product = {
      base_price_cents: 6500,
      product_variants: [
        { price_override_cents: 6200 },
        { price_override_cents: null },
      ],
    }

    expect(getEffectivePriceCents(product, product.product_variants[0])).toBe(6200)
    expect(getEffectivePriceCents(product, product.product_variants[1])).toBe(6500)
    expect(getLowestEffectivePriceCents(product)).toBe(6200)
  })
})

describe('getErrorMessage', () => {
  it('includes the message and Supabase error metadata', () => {
    expect(getErrorMessage({
      message: 'Request failed',
      code: 'PGRST116',
      details: 'No rows found',
      hint: 'Check the filter',
    })).toBe('Request failed — code: PGRST116 — details: No rows found — hint: Check the filter')
  })

  it('supports Error objects and strings', () => {
    expect(getErrorMessage(new Error('Network unavailable'))).toBe('Network unavailable')
    expect(getErrorMessage('Request timed out')).toBe('Request timed out')
  })
})
