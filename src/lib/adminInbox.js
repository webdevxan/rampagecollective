export const escapeSearchTerm = (value) =>
  String(value).replace(/[\\%_"]/g, (character) => `\\${character}`)

const csvSafeValue = (value) => {
  const text = String(value ?? '')
  const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text
  return `"${safeText.replace(/"/g, '""')}"`
}

export const buildSubscribersCsv = (subscribers) => {
  const rows = [
    ['email', 'source', 'date'],
    ...subscribers.map((subscriber) => [
      subscriber.email,
      subscriber.source,
      subscriber.created_at,
    ]),
  ]
  return rows.map((row) => row.map(csvSafeValue).join(',')).join('\r\n')
}

export const buildReplyMailto = (message) => {
  const subject = encodeURIComponent(`Re: ${message.topic ?? ''}`)
  const body = message.order_number
    ? encodeURIComponent(`Order number: ${message.order_number}`)
    : ''
  return `mailto:${message.email}?subject=${subject}${body ? `&body=${body}` : ''}`
}

export const formatAdminDate = (value) => {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Unknown date' : date.toLocaleString()
}

export const fetchAllSubscribers = async (client) => {
  const subscribers = []
  let offset = 0

  while (true) {
    const { data, error } = await client
      .from('newsletter_subscribers')
      .select('email, source, created_at')
      .order('created_at', { ascending: false })
      .range(offset, offset + 999)

    if (error) throw error
    const page = data ?? []
    subscribers.push(...page)
    if (page.length < 1000) return subscribers
    offset += 1000
  }
}
