import { SUPABASE_NOT_CONFIGURED_MESSAGE } from './products'

const isNotConfigured = (text) =>
  /supabase client.*not configured|missing supabase environment|supabase is not configured|store isn't connected to its database yet/i.test(text)

const isNetworkError = (err, text) =>
  err?.name === 'AbortError'
  || /failed to fetch|fetch failed|network error|network request|timed?\s*out|timeout|connection refused|offline/i.test(text)

export const describeShopError = (err) => {
  const text = typeof err === 'string'
    ? err
    : [err?.message, err?.name].filter((value) => typeof value === 'string').join(' ')

  if (isNotConfigured(text)) return SUPABASE_NOT_CONFIGURED_MESSAGE
  if (isNetworkError(err, text)) {
    return "We can't reach the store right now. Please check your connection and try again."
  }
  return 'Something went wrong loading the store. Please try again in a moment.'
}
