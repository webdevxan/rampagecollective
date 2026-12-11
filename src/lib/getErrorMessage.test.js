import { describe, expect, it } from 'vitest'
import { describeError, isExpiredSessionError } from './getErrorMessage'

describe('describeError', () => {
  it('describes network and timeout failures', () => {
    expect(describeError(new TypeError('Failed to fetch')).message)
      .toBe("Can't reach the server. Check your internet connection and try again. Failed to fetch")
    expect(describeError(new TypeError('fetch failed')).message)
      .toBe("Can't reach the server. Check your internet connection and try again. fetch failed")
    expect(describeError({ name: 'AbortError', message: 'The operation timed out' }).message)
      .toBe("Can't reach the server. Check your internet connection and try again. The operation timed out")
  })

  it('shows JavaScript exception messages and their save step in technical details', () => {
    const description = describeError(
      new TypeError("Cannot read properties of undefined (reading 'map')"),
      'Saving product',
    )

    expect(description.message)
      .toBe("Something broke inside the app while saving the product: Cannot read properties of undefined (reading 'map')")
    expect(description.details).toContain('step Saving product')
    expect(description.details).toContain('Error type: TypeError')
  })

  it('redacts credentials, email addresses, and request bodies from JavaScript errors', () => {
    const description = describeError(new Error(
      'api_key=private user@example.com request body: {"token":"secret"}',
    ), 'Saving product')

    expect(JSON.stringify(description)).not.toMatch(/private|user@example\.com|secret/)
    expect(description.message).toContain('[redacted email]')
    expect(description.message).toContain('request body: [redacted]')
  })

  it.each([
    ['products_slug_key', 'Another product already uses this slug. Change the slug and try again.'],
    ['product_variants_sku_key', 'This SKU is already used by another variant.'],
    ['product_variants_product_id_size_color_key', 'This size and color already exists for this product.'],
    ['categories_slug_key', 'A category with this name already exists.'],
    ['unclassified_unique_key', 'This value is already in use.'],
  ])('maps duplicate constraint %s', (constraint, message) => {
    expect(describeError({
      code: '23505',
      constraint,
      message: 'duplicate key value violates unique constraint',
    }).message).toBe(message)
  })

  it.each([
    ['23503', "This item is linked to other records, so it can't be changed or removed."],
    ['23514', 'A value is outside the allowed range, for example a negative price or stock.'],
    ['23502', 'A required field is missing.'],
    ['22P02', 'A value has the wrong format.'],
    ['42501', "You don't have permission to do that. Try signing out and in again."],
    ['PGRST116', 'That item no longer exists. It may have been deleted. Refresh the page.'],
    ['PGRST204', 'The app and the database are out of sync: stock_quantity. The schema may need updating.'],
    ['42703', 'The app and the database are out of sync: products. The schema may need updating.'],
    ['42P01', 'The app and the database are out of sync: inventory. The schema may need updating.'],
  ])('maps database code %s', (code, message) => {
    const error = {
      code,
      message: {
        PGRST204: "Could not find the 'stock_quantity' column of 'products' in the schema cache",
        '42703': 'column products.name does not exist',
        '42P01': 'relation "inventory" does not exist',
      }[code] ?? 'database operation failed',
      column: code === 'PGRST204' ? undefined : undefined,
      table: code === '42703' ? 'products' : undefined,
      constraint: code === '42703' ? undefined : undefined,
    }
    expect(describeError(error).message).toBe(message)
  })

  it('maps RLS and permission-denied text', () => {
    expect(describeError({ message: 'new row violates row-level security policy' }).message)
      .toBe("You don't have permission to do that. Try signing out and in again.")
    expect(describeError({ message: 'permission denied for table products' }).message)
      .toBe("You don't have permission to do that. Try signing out and in again.")
  })

  it('identifies the missing column and table for not-null violations', () => {
    const description = describeError({
      code: '23502',
      message: 'null value in column "id" of relation "product_images" violates not-null constraint',
    })

    expect(description.message).toBe('A required field is missing: id in product_images.')
    expect(description.details).toContain('column id')
    expect(description.details).toContain('table product_images')
  })

  it('names the foreign-key constraint for reference violations', () => {
    const description = describeError({
      code: '23503',
      message: 'insert or update violates foreign key constraint "product_images_product_id_fkey"',
    })

    expect(description.message)
      .toBe("This item is linked to other records, so it can't be changed or removed: product_images_product_id_fkey.")
    expect(description.details).toContain('constraint product_images_product_id_fkey')
  })

  it('maps expired sessions and recognizes them for redirect handling', () => {
    const error = { code: 'PGRST301', message: 'JWT expired' }
    expect(describeError(error).message).toBe('Your session expired. Please sign in again.')
    expect(isExpiredSessionError(error)).toBe(true)
    expect(describeError({ status: 401, message: 'Unauthorized' }).message)
      .toBe('Your session expired. Please sign in again.')
  })

  it('maps rate limits, server errors, and storage errors', () => {
    expect(describeError({ status: 429, message: 'Too many requests' }).message)
      .toBe('Too many requests. Wait a minute and try again.')
    expect(describeError({ status: 503, message: 'Service unavailable' }).message)
      .toBe('The server had a problem. Try again in a moment.')
    expect(describeError({ statusCode: '413', message: 'Payload too large' }).message)
      .toBe('File is too large. Maximum is 5MB.')
    expect(describeError({ statusCode: '415', message: 'mime type is not supported' }).message)
      .toBe("This file type isn't allowed. Use JPG, PNG or WebP.")
    expect(describeError({ message: 'Bucket not found' }).message)
      .toBe('The product image storage bucket is missing. Ask an administrator to create it.')
    expect(describeError({ status: 403, message: 'Storage permission denied' }).message)
      .toBe("You don't have permission to manage product photos. Try signing out and in again.")
    expect(describeError({
      message: 'new row violates row-level security policy',
    }, 'Uploading photos').message)
      .toBe("Uploading photos: You don't have permission to manage product photos. Try signing out and in again.")
  })

  it('adds context and limits technical details to safe metadata', () => {
    const description = describeError({
      code: '23505',
      constraint: 'products_slug_key',
      message: 'password=secret API_KEY=private request body is not safe',
      details: 'Sensitive values must not be copied',
      status: 409,
    }, 'Saving product')

    expect(description.message)
      .toBe('Saving product: Another product already uses this slug. Change the slug and try again.')
    expect(description.details).toBe('code 23505 · constraint products_slug_key · status 409')
    expect(JSON.stringify(description)).not.toMatch(/secret|private|Sensitive values/)
    expect(describeError({ code: '23505', constraint: 'products_slug_key' }, 'token=private')
      .message).toContain('[redacted]')
  })

  it('maps missing Supabase configuration', () => {
    expect(describeError(new Error("The store isn't connected to its database yet. Check the Supabase environment variables.")).message)
      .toBe("Something broke inside the app: The store isn't connected to its database yet. Check the Supabase environment variables.")
  })

  it('never returns an empty message for unknown inputs', () => {
    for (const input of [null, undefined, 'opaque failure string', {}]) {
      const description = describeError(input)
      expect(description.message).toBe('Something unexpected went wrong.')
      expect(description.message).not.toBe('')
      expect(description.details).not.toBe('')
    }
  })
})
