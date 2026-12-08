export const describeFormError = (err, form = 'newsletter') => {
  const message = typeof err === 'string' ? err : err?.message

  if (/rate_limited/i.test(message ?? '')) {
    return form === 'contact'
      ? "You've sent several messages recently. Please wait a while before sending another."
      : 'Too many attempts. Please try again later.'
  }

  if (
    err?.name === 'AbortError'
    || /failed to fetch|fetch failed|network error|network request|timed?\s*out|timeout|connection refused|offline/i.test(message ?? '')
  ) {
    return "We can't reach the server. Please try again."
  }

  return 'Something went wrong. Please try again.'
}
