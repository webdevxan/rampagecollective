import { describe, expect, it } from 'vitest'
import { describeFormError } from './describeFormError'

describe('describeFormError', () => {
  it('describes rate-limited form submissions', () => {
    expect(describeFormError({ message: 'request rate_limited' }))
      .toBe('Too many attempts. Please try again later.')
    expect(describeFormError({ message: 'rate_limited' }, 'contact'))
      .toBe("You've sent several messages recently. Please wait a while before sending another.")
  })

  it('describes network errors without exposing technical details', () => {
    expect(describeFormError(new TypeError('Failed to fetch secret.example')))
      .toBe("We can't reach the server. Please try again.")
  })

  it('uses a friendly fallback for unknown errors', () => {
    expect(describeFormError({ code: 'XX001', message: 'private database details' }))
      .toBe('Something went wrong. Please try again.')
  })
})
