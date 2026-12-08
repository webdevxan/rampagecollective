// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { mocks } = vi.hoisted(() => {
  const handlers = []
  const channel = {
    on: vi.fn((_type, _filter, callback) => {
      handlers.push(callback)
      return channel
    }),
    subscribe: vi.fn((callback) => {
      callback?.('SUBSCRIBED')
      return channel
    }),
  }

  return {
    mocks: {
      handlers,
      channel,
      client: {
        channel: vi.fn(() => channel),
        removeChannel: vi.fn(),
      },
      fetchProducts: vi.fn(),
    },
  }
})

vi.mock('../lib/supabase', () => ({ supabase: mocks.client }))
vi.mock('../lib/products', () => ({
  fetchActiveProducts: mocks.fetchProducts,
  SUPABASE_NOT_CONFIGURED_MESSAGE: "The store isn't connected to its database yet. Check the Supabase environment variables.",
}))

import { useProducts } from './useProducts'

describe('useProducts realtime updates', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
    mocks.handlers.length = 0
    mocks.fetchProducts.mockReset()
    mocks.client.channel.mockClear()
    mocks.client.removeChannel.mockClear()
  })

  it('coalesces a burst of change events into one refetch', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    mocks.fetchProducts.mockResolvedValue([])

    const { result } = renderHook(() => useProducts())
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.loading).toBe(false)
    expect(mocks.fetchProducts).toHaveBeenCalledTimes(1)

    act(() => {
      for (let index = 0; index < 5; index += 1) {
        mocks.handlers[index]?.()
      }
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })

    expect(mocks.fetchProducts).toHaveBeenCalledTimes(2)
  })
})
