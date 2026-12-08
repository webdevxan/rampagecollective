import { describe, expect, it } from 'vitest'
import { describeShopError } from './describeShopError'
import { SUPABASE_NOT_CONFIGURED_MESSAGE } from './products'

describe('describeShopError', () => {
  it('describes network problems without exposing technical details', () => {
    expect(describeShopError(new TypeError('Failed to fetch from internal.example')))
      .toBe("We can't reach the store right now. Please check your connection and try again.")
  })

  it('uses a friendly fallback for unknown errors', () => {
    expect(describeShopError({ code: 'XX001', message: 'private database detail' }))
      .toBe('Something went wrong loading the store. Please try again in a moment.')
  })

  it('keeps the existing not-configured message', () => {
    expect(describeShopError(new Error(SUPABASE_NOT_CONFIGURED_MESSAGE)))
      .toBe(SUPABASE_NOT_CONFIGURED_MESSAGE)
  })
})
