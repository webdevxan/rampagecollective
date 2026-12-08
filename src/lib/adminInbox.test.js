import { describe, expect, it } from 'vitest'
import {
  buildReplyMailto,
  buildSubscribersCsv,
  escapeSearchTerm,
} from './adminInbox'

describe('admin inbox helpers', () => {
  it('quotes CSV fields, escapes quotes, commas, and newlines, and neutralizes formulas', () => {
    const csv = buildSubscribersCsv([
      {
        email: '=SUM("a,b")',
        source: 'source,\nname',
        created_at: '@VALUE(1)',
      },
      {
        email: 'person@example.com',
        source: '+signup',
        created_at: '2026-01-02',
      },
    ])

    expect(csv).toBe(
      '"email","source","date"\r\n'
      + `"'=SUM(""a,b"")","source,\nname","'@VALUE(1)"\r\n`
      + '"person@example.com","\'+signup","2026-01-02"',
    )
  })

  it('escapes search wildcard and expression characters', () => {
    expect(escapeSearchTerm('100%_off\\now,"yes"'))
      .toBe(String.raw`100\%\_off\\now,\"yes\"`)
  })

  it('encodes reply subject and order number for mailto links', () => {
    expect(buildReplyMailto({
      email: 'person+tag@example.com',
      topic: 'Returns & Exchanges? #1',
      order_number: 'A&B / 2',
    })).toBe(
      'mailto:person+tag@example.com?subject=Re%3A%20Returns%20%26%20Exchanges%3F%20%231'
      + '&body=Order%20number%3A%20A%26B%20%2F%202',
    )
  })
})
