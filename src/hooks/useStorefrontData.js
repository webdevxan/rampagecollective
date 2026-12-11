import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { SUPABASE_NOT_CONFIGURED_MESSAGE } from '../lib/products'

let fallbackChannelId = 0
const DEFAULT_REALTIME_TABLES = ['products', 'product_variants', 'product_images']
const NOT_CONFIGURED_ERROR = new Error(SUPABASE_NOT_CONFIGURED_MESSAGE)

const getChannelId = () =>
  globalThis.crypto?.randomUUID?.() ?? `storefront-${++fallbackChannelId}`

export function useStorefrontData({
  queryKey,
  queryName,
  emptyData,
  fetchData,
  realtimeTables = DEFAULT_REALTIME_TABLES,
}) {
  const fetchDataRef = useRef(fetchData)
  useEffect(() => {
    fetchDataRef.current = fetchData
  }, [fetchData])

  const [state, setState] = useState(() => ({
    queryKey,
    data: emptyData,
    loading: Boolean(supabase),
    error: supabase ? null : NOT_CONFIGURED_ERROR,
    stale: false,
    hasLoaded: false,
  }))
  const stateRef = useRef(state)
  const requestId = useRef(0)

  const commitState = useCallback((nextState) => {
    stateRef.current = nextState
    setState(nextState)
  }, [])

  const refetch = useCallback(async () => {
    if (!supabase) return

    const request = ++requestId.current
    const previousState = stateRef.current
    const hasLoaded = previousState.queryKey === queryKey && previousState.hasLoaded

    try {
      const data = await fetchDataRef.current()
      if (request !== requestId.current) return
      commitState({
        queryKey,
        data,
        loading: false,
        error: null,
        stale: false,
        hasLoaded: true,
      })
    } catch (error) {
      if (request !== requestId.current) return
      if (import.meta.env.DEV) console.error(error?.code ?? '', error?.message ?? '')
      commitState({
        queryKey,
        data: hasLoaded ? previousState.data : emptyData,
        loading: false,
        error: hasLoaded ? null : error,
        stale: hasLoaded,
        hasLoaded,
      })
    }
  }, [commitState, emptyData, queryKey])

  useEffect(() => {
    if (!supabase) return undefined

    void refetch()
    return () => {
      requestId.current += 1
    }
  }, [commitState, emptyData, queryKey, refetch])

  useEffect(() => {
    if (!supabase) return undefined

    let debounceTimer
    const channel = supabase.channel(`${queryName}-${getChannelId()}`)
    const scheduleRefetch = () => {
      clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        debounceTimer = undefined
        void refetch()
      }, 300)
    }

    for (const table of realtimeTables) {
      for (const event of ['INSERT', 'UPDATE', 'DELETE']) {
        channel.on(
          'postgres_changes',
          { event, schema: 'public', table },
          scheduleRefetch,
        )
      }
    }

    channel.subscribe((status) => {
      if (import.meta.env.DEV) console.debug('Storefront realtime subscription:', status)
    })

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return
      clearTimeout(debounceTimer)
      debounceTimer = undefined
      void refetch()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    const pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') void refetch()
    }, 60_000)

    return () => {
      clearTimeout(debounceTimer)
      clearInterval(pollTimer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      void supabase.removeChannel(channel)
    }
  }, [queryName, realtimeTables, refetch])

  if (!supabase) {
    return { data: emptyData, loading: false, error: NOT_CONFIGURED_ERROR, stale: false, refetch }
  }

  if (state.queryKey !== queryKey) {
    return { data: emptyData, loading: true, error: null, stale: false, refetch }
  }

  return {
    data: state.data,
    loading: state.loading,
    error: state.error,
    stale: state.stale,
    refetch,
  }
}
