const readText = (value) => (typeof value === 'string' ? value.trim() : '')

export const sanitizeErrorText = (value) => String(value ?? '')
  .replace(/\b(api[_ -]?key|token|password|secret|authorization)\b["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1=[redacted]')
  .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted email]')
  .replace(/\b(request|response)\s+body\b\s*[:=]\s*[\s\S]*/gi, '$1 body: [redacted]')

const safeIdentifier = (value) => {
  const identifier = readText(value)
  return /^[a-zA-Z_][a-zA-Z0-9_$.]*$/.test(identifier) ? identifier : ''
}

const getSchemaName = (error, searchableText) => {
  const directName = safeIdentifier(error?.column)
    || safeIdentifier(error?.table)
    || safeIdentifier(error?.relation)
  if (directName) return directName

  const foundColumnMatch = searchableText.match(/["']([a-zA-Z_][a-zA-Z0-9_]*)["']\s+column/i)
  if (foundColumnMatch) return foundColumnMatch[1]
  const columnMatch = searchableText.match(/column\s+["']([a-zA-Z_][a-zA-Z0-9_]*)["']/i)
    ?? searchableText.match(/column\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+(?:does not exist|is missing)/i)
  if (columnMatch) return columnMatch[1]
  const tableMatch = searchableText.match(/relation\s+["']?([a-zA-Z_][a-zA-Z0-9_.]*)["']?/i)
  return tableMatch?.[1] ?? 'database schema'
}

const getNotNullViolation = (error) => {
  const match = readText(error?.message)
    .match(/null value in column\s+["']?([a-zA-Z_][a-zA-Z0-9_$]*)["']?\s+of relation\s+["']?([a-zA-Z_][a-zA-Z0-9_$.]*)["']?/i)

  if (!match) return null
  return {
    column: safeIdentifier(match[1]),
    table: safeIdentifier(match[2]),
  }
}

const getConstraintName = (error) => {
  const directConstraint = safeIdentifier(error?.constraint)
  if (directConstraint) return directConstraint

  const match = `${readText(error?.message)} ${readText(error?.details)}`
    .match(/constraint\s+["']?([a-zA-Z_][a-zA-Z0-9_$]*)["']?/i)
  return safeIdentifier(match?.[1])
}

const isNetworkFailure = (error, searchableText) =>
  error?.name === 'AbortError'
  || /failed to fetch|fetch failed|network error|network request|timed?\s*out|timeout|connection refused|offline/i.test(searchableText)

const getStorageMessage = (error, searchableText, status, context) => {
  if (
    status === 413
    || /file too large|object exceeded.*size|maximum.*(upload|file|size)|entity too large/i.test(searchableText)
  ) {
    return 'File is too large. Maximum is 5MB.'
  }
  if (
    status === 415
    || /mime type|content.?type.*(not allowed|unsupported)|file type.*not allowed/i.test(searchableText)
  ) {
    return "This file type isn't allowed. Use JPG, PNG or WebP."
  }
  if (/bucket.*(not found|does not exist)|no such bucket/i.test(searchableText)) {
    return 'The product image storage bucket is missing. Ask an administrator to create it.'
  }
  if (
    (/storage|bucket|object|photo|image/i.test(`${searchableText} ${context}`))
    && (
      status === 403
      || /permission denied|not authorized|row-level security/i.test(searchableText)
    )
  ) {
    return "You don't have permission to manage product photos. Try signing out and in again."
  }
  return ''
}

export const isExpiredSessionError = (error) => {
  const code = readText(error?.code).toUpperCase()
  const searchableText = [
    error?.message,
    error?.details,
    error?.hint,
    error?.name,
  ].map(readText).join(' ')
  const status = Number(error?.status ?? error?.statusCode ?? error?.httpStatus)

  return code === 'PGRST301'
    || status === 401
    || /jwt expired|token expired|invalid jwt|session expired/i.test(searchableText)
}

const classifyError = (error, context) => {
  if (error == null || typeof error !== 'object') {
    return 'Something unexpected went wrong.'
  }

  const code = readText(error.code).toUpperCase()
  const searchableText = [
    error.message,
    error.details,
    error.hint,
    error.constraint,
    error.name,
    error.statusText,
  ].map(readText).join(' ')
  const status = Number(error.status ?? error.statusCode ?? error.httpStatus)

  if (isNetworkFailure(error, searchableText)) {
    return "Can't reach the server. Check your internet connection and try again."
  }

  const storageMessage = getStorageMessage(error, searchableText, status, context)
  if (storageMessage) return storageMessage

  if (isExpiredSessionError(error)) {
    return 'Your session expired. Please sign in again.'
  }

  if (code === '23505') {
    const constraint = `${safeIdentifier(error.constraint)} ${searchableText}`.toLowerCase()
    if (/categor(?:y|ies)/.test(constraint)) {
      return 'A category with this name already exists.'
    }
    if (/product.*slug|slug.*product/.test(constraint)) {
      return 'Another product already uses this slug. Change the slug and try again.'
    }
    if (/variant.*sku|sku.*variant|product_variants.*sku/.test(constraint)) {
      return 'This SKU is already used by another variant.'
    }
    if (/variant.*size.*color|variant.*color.*size|product_variants.*size.*color/.test(constraint)) {
      return 'This size and color already exists for this product.'
    }
    return 'This value is already in use.'
  }

  if (code === '23503') {
    const constraint = getConstraintName(error)
    return constraint
      ? `This item is linked to other records, so it can't be changed or removed: ${constraint}.`
      : "This item is linked to other records, so it can't be changed or removed."
  }
  if (code === '23514') {
    return 'A value is outside the allowed range, for example a negative price or stock.'
  }
  if (code === '23502') {
    const violation = getNotNullViolation(error)
    if (violation?.column && violation.table) {
      return `A required field is missing: ${violation.column} in ${violation.table}.`
    }
    return 'A required field is missing.'
  }
  if (code === '22P02') {
    return 'A value has the wrong format.'
  }
  if (
    code === '42501'
    || /row-level security|permission denied|not authorized|insufficient privilege/i.test(searchableText)
  ) {
    return "You don't have permission to do that. Try signing out and in again."
  }
  if (code === 'PGRST116' || error.zeroRowsAffected === true) {
    return 'That item no longer exists. It may have been deleted. Refresh the page.'
  }
  if (['PGRST204', '42703', '42P01'].includes(code)) {
    const name = getSchemaName(error, searchableText)
    return `The app and the database are out of sync: ${name}. The schema may need updating.`
  }
  if (status === 429 || code === '429') {
    return 'Too many requests. Wait a minute and try again.'
  }
  if (status >= 500 && status <= 599) {
    return 'The server had a problem. Try again in a moment.'
  }
  if (/supabase client.*not configured|missing supabase environment|supabase is not configured|store isn't connected to its database yet/i.test(searchableText)) {
    return "The store isn't connected to its database yet. Check the Supabase environment variables."
  }

  return 'Something unexpected went wrong.'
}

const getTechnicalDetails = (error, step = '') => {
  if (error == null) return 'Error type: null'
  if (typeof error !== 'object') return `Error type: ${typeof error}`

  const rawCode = readText(error.code)
  const code = /^[a-zA-Z0-9_-]+$/.test(rawCode) ? rawCode : ''
  const constraint = code === '23503' ? getConstraintName(error) : safeIdentifier(error.constraint)
  const notNullViolation = code === '23502' ? getNotNullViolation(error) : null
  const column = safeIdentifier(error.column) || notNullViolation?.column
  const table = safeIdentifier(error.table) || notNullViolation?.table
  const status = Number(error.status ?? error.statusCode ?? error.httpStatus)
  const details = []
  if (step) details.push(`step ${sanitizeErrorText(step).slice(0, 80)}`)
  if (code) details.push(`code ${code}`)
  if (constraint) details.push(`constraint ${constraint}`)
  if (column) details.push(`column ${column}`)
  if (table) details.push(`table ${table}`)
  if (Number.isFinite(status) && status > 0) details.push(`status ${status}`)
  const name = safeIdentifier(error.name)
  if (name && (details.length === 0 || step)) details.push(`Error type: ${name}`)
  return details.length > 0 ? details.join(' · ') : 'No safe technical details available.'
}

const isJavaScriptError = (error) => error instanceof Error
  || (typeof error?.name === 'string' && /^[A-Za-z]*Error$/.test(error.name))

const getJavaScriptFailureMessage = (error, context) => {
  const message = sanitizeErrorText(error?.message)
  if (!message) return ''

  const normalizedContext = readText(context).toLowerCase()
  const action = normalizedContext.startsWith('saving photo details')
    ? 'saving the product photos'
    : normalizedContext.startsWith('uploading photos')
      ? 'uploading product photos'
      : normalizedContext.startsWith('saving product')
        ? 'saving the product'
        : normalizedContext

  if (isNetworkFailure(error, message)) {
    const networkMessage = classifyError(error, context)
    return `${networkMessage} ${message}`
  }
  return `Something broke inside the app${action ? ` while ${action}` : ''}: ${message}`
}

export const describeError = (err, context) => {
  const prefix = sanitizeErrorText(context)
    .replace(/\s+/g, ' ')
    .slice(0, 80)
  const baseMessage = isJavaScriptError(err)
    ? getJavaScriptFailureMessage(err, prefix) || classifyError(err, prefix)
    : classifyError(err, prefix)
  const hasJavaScriptDetails = isJavaScriptError(err)
  return {
    message: hasJavaScriptDetails ? baseMessage : prefix ? `${prefix}: ${baseMessage}` : baseMessage,
    details: getTechnicalDetails(err, hasJavaScriptDetails ? prefix : ''),
  }
}

export const getErrorMessage = (err) => {
  if (typeof err === 'string') {
    return err.trim() || 'An unexpected error occurred.'
  }

  if (!err || typeof err !== 'object') {
    return 'An unexpected error occurred.'
  }

  const message = typeof err.message === 'string' ? err.message.trim() : ''
  const metadata = [
    ['code', err.code],
    ['details', err.details],
    ['hint', err.hint],
  ]
    .filter(([, value]) => typeof value === 'string' && value.trim() !== '')
    .map(([label, value]) => `${label}: ${value.trim()}`)

  if (!message && metadata.length === 0) {
    return 'An unexpected error occurred.'
  }

  return [message || 'Database request failed.', ...metadata].join(' — ')
}
