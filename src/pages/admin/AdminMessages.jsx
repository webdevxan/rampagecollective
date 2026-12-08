import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { describeError } from '../../lib/getErrorMessage'
import { buildReplyMailto, escapeSearchTerm, formatAdminDate } from '../../lib/adminInbox'
import AdminNavigation from '../../components/admin/AdminNavigation'
import ErrorNotice from '../../components/admin/ErrorNotice'

const PAGE_SIZE = 25
const statuses = ['all', 'new', 'read', 'resolved']
const statusLabels = { all: 'All', new: 'New', read: 'Read', resolved: 'Resolved' }

const raiseIfError = ({ error, ...result }) => {
  if (error) throw error
  return result
}

function AdminMessagesPage() {
  const [messages, setMessages] = useState([])
  const [selectedMessage, setSelectedMessage] = useState(null)
  const [counts, setCounts] = useState({ all: 0, new: 0, read: 0, resolved: 0 })
  const [status, setStatus] = useState('new')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [countError, setCountError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [actionStatus, setActionStatus] = useState('')
  const [savingId, setSavingId] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const loadCounts = useCallback(async () => {
    try {
      const results = await Promise.all(statuses.map(async (filter) => {
        let query = supabase.from('contact_messages').select('id', { count: 'exact', head: true })
        if (filter !== 'all') query = query.eq('status', filter)
        const result = await query
        if (result.error) throw result.error
        return [filter, result.count ?? 0]
      }))
      setCounts(Object.fromEntries(results))
      setCountError(null)
    } catch (error) {
      setCountError(describeError(error, 'Loading message counts'))
    }
  }, [])

  const loadMessages = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      let request = supabase
        .from('contact_messages')
        .select('id, name, email, topic, order_number, message, status, created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)

      if (status !== 'all') request = request.eq('status', status)
      if (debouncedSearch) {
        const escaped = escapeSearchTerm(debouncedSearch)
        request = request.or(
          ['name', 'email', 'message'].map((column) => `${column}.ilike."%${escaped}%"`).join(','),
        )
      }

      const result = raiseIfError(await request)
      setMessages(result.data ?? [])
      setTotal(result.count ?? 0)
    } catch (error) {
      setLoadError(describeError(error, 'Loading messages'))
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, page, status])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadMessages(), 0)
    return () => window.clearTimeout(timer)
  }, [loadMessages, retryKey])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCounts(), 0)
    return () => window.clearTimeout(timer)
  }, [loadCounts, retryKey])

  const emitMessagesUpdated = () => {
    window.dispatchEvent(new Event('admin:messages-updated'))
  }

  const markAsReadOnOpen = async (message) => {
    setSelectedMessage(message)
    setActionError(null)
    if (message.status !== 'new') return

    try {
      const { data, error } = await supabase
        .from('contact_messages')
        .update({ status: 'read' })
        .eq('id', message.id)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw Object.assign(new Error('Message was already removed.'), { code: 'PGRST116' })
      const updatedMessage = { ...message, status: 'read' }
      setSelectedMessage(updatedMessage)
      setMessages((current) => current.map((item) => item.id === message.id ? updatedMessage : item))
      emitMessagesUpdated()
      void loadCounts()
      void loadMessages()
    } catch (error) {
      setActionError(describeError(error, 'Marking message as read'))
    }
  }

  const updateStatus = async (message, nextStatus) => {
    if (savingId) return
    const previousStatus = message.status
    const updatedMessage = { ...message, status: nextStatus }
    setSavingId(message.id)
    setActionError(null)
    setActionStatus('')
    setMessages((current) => current.map((item) => item.id === message.id ? updatedMessage : item))
    setSelectedMessage((current) => current?.id === message.id ? updatedMessage : current)

    try {
      const { data, error } = await supabase
        .from('contact_messages')
        .update({ status: nextStatus })
        .eq('id', message.id)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw Object.assign(new Error('Message was already removed.'), { code: 'PGRST116' })
      setActionStatus(`Message marked ${nextStatus}.`)
      emitMessagesUpdated()
      void loadCounts()
      void loadMessages()
    } catch (error) {
      const description = describeError(error, 'Updating message status')
      description.message = `${description.message} The previous status was restored.`
      setActionError(description)
      const restored = { ...message, status: previousStatus }
      setMessages((current) => current.map((item) => item.id === message.id ? restored : item))
      setSelectedMessage((current) => current?.id === message.id ? restored : current)
    } finally {
      setSavingId('')
    }
  }

  const removeMessage = async (message) => {
    if (!window.confirm('Remove this message? This cannot be undone.')) return
    setActionError(null)
    setActionStatus('')
    try {
      const { data, error } = await supabase
        .from('contact_messages')
        .delete()
        .eq('id', message.id)
        .select('id')
        .maybeSingle()
      if (error) throw error
      setMessages((current) => current.filter((item) => item.id !== message.id))
      setSelectedMessage((current) => current?.id === message.id ? null : current)
      if (!data) setActionStatus('That message was already removed.')
      emitMessagesUpdated()
      void loadCounts()
      void loadMessages()
    } catch (error) {
      setActionError(describeError(error, 'Removing message'))
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-screen-2xl">
        <header className="mb-6 border-b border-charcoal/15 pb-5">
          <h1 className="text-3xl font-bold">Messages</h1>
          <p className="mt-2 text-sm text-muted">Review and manage contact requests.</p>
        </header>
        <AdminNavigation />

        {countError && <ErrorNotice error={countError} className="mb-4" />}
        {actionError && <ErrorNotice error={actionError} className="mb-4" />}
        {actionStatus && <p role="status" className="mb-4 border border-charcoal/15 bg-white p-3 text-sm">{actionStatus}</p>}

        <section className="border border-charcoal/15 bg-white p-4 sm:p-6">
          <div className="mb-5 flex flex-col gap-4">
            <div className="flex flex-wrap gap-2" aria-label="Filter by status">
              {statuses.map((filter) => (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={status === filter}
                  onClick={() => {
                    setStatus(filter)
                    setPage(0)
                  }}
                  className={`inline-flex min-h-11 items-center gap-2 border px-4 text-sm ${
                    status === filter ? 'border-charcoal bg-charcoal text-bone' : 'border-charcoal/20'
                  }`}
                >
                  {statusLabels[filter]}
                  <span>{counts[filter]}</span>
                </button>
              ))}
            </div>
            <label htmlFor="message-search" className="sr-only">Search name, email, or message</label>
            <input
              id="message-search"
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(0)
              }}
              placeholder="Search name, email, or message"
              className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none sm:max-w-md"
            />
          </div>

          {loadError ? (
            <div className="space-y-3">
              <ErrorNotice error={loadError} />
              <button type="button" onClick={() => setRetryKey((current) => current + 1)} className="min-h-11 border border-charcoal/20 px-4">
                Try again
              </button>
            </div>
          ) : loading ? (
            <p className="py-12 text-center text-sm text-muted">Loading messages…</p>
          ) : messages.length === 0 ? (
            <p className="py-12 text-center text-muted">
              {debouncedSearch ? 'No messages match your search.' : `No ${status === 'all' ? '' : `${status} `}messages.`}
            </p>
          ) : (
            <>
              <div className="space-y-3">
                {messages.map((message) => (
                  <button
                    key={message.id}
                    type="button"
                    onClick={() => void markAsReadOnOpen(message)}
                    className={`block min-h-11 w-full border p-4 text-left hover:border-charcoal ${
                      selectedMessage?.id === message.id ? 'border-charcoal' : 'border-charcoal/15'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-semibold">{message.name}</p>
                        <p className="break-all text-sm text-muted">{message.email}</p>
                      </div>
                      <span className="border border-charcoal/15 px-2 py-1 text-[10px] uppercase tracking-[0.12em]">{message.status}</span>
                    </div>
                    <p className="mt-2 text-sm"><span className="font-medium">{message.topic}</span>{message.order_number && <span className="text-muted"> · Order {message.order_number}</span>}</p>
                    <p className="mt-2 break-words text-sm text-muted">{message.message.slice(0, 120)}{message.message.length > 120 ? '…' : ''}</p>
                    <p className="mt-2 text-xs text-muted">{formatAdminDate(message.created_at)}</p>
                  </button>
                ))}
              </div>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-charcoal/10 pt-4">
                <p className="text-sm text-muted">Page {page + 1} of {pageCount}</p>
                <div className="flex gap-2">
                  <button type="button" disabled={page === 0} onClick={() => setPage((current) => current - 1)} className="min-h-11 border border-charcoal/20 px-4 disabled:opacity-40">Previous</button>
                  <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage((current) => current + 1)} className="min-h-11 border border-charcoal/20 px-4 disabled:opacity-40">Next</button>
                </div>
              </div>
            </>
          )}
        </section>

        {selectedMessage && (
          <section aria-label="Message details" className="mt-6 border border-charcoal/15 bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-charcoal/10 pb-4">
              <div className="min-w-0">
                <h2 className="break-words text-xl font-semibold">{selectedMessage.name}</h2>
                <p className="break-all text-sm text-muted">{selectedMessage.email}</p>
                <p className="mt-1 text-sm">{selectedMessage.topic}</p>
                {selectedMessage.order_number && <p className="mt-1 text-sm text-muted">Order {selectedMessage.order_number}</p>}
                <p className="mt-1 text-xs text-muted">{formatAdminDate(selectedMessage.created_at)}</p>
              </div>
              <span className="border border-charcoal/15 px-3 py-1 text-xs uppercase tracking-[0.12em]">{selectedMessage.status}</span>
            </div>
            <p className="whitespace-pre-wrap break-words py-5 text-sm leading-6">{selectedMessage.message}</p>
            <div className="flex flex-wrap gap-2 border-t border-charcoal/10 pt-4">
              {selectedMessage.status !== 'read' && (
                <button type="button" disabled={Boolean(savingId)} onClick={() => void updateStatus(selectedMessage, 'read')} className="min-h-11 border border-charcoal/20 px-4 text-sm disabled:opacity-50">Mark as read</button>
              )}
              {selectedMessage.status !== 'resolved' && (
                <button type="button" disabled={Boolean(savingId)} onClick={() => void updateStatus(selectedMessage, 'resolved')} className="min-h-11 border border-charcoal/20 px-4 text-sm disabled:opacity-50">Mark as resolved</button>
              )}
              {selectedMessage.status !== 'new' && (
                <button type="button" disabled={Boolean(savingId)} onClick={() => void updateStatus(selectedMessage, 'new')} className="min-h-11 border border-charcoal/20 px-4 text-sm disabled:opacity-50">Mark as new again</button>
              )}
              <a href={buildReplyMailto(selectedMessage)} className="inline-flex min-h-11 items-center border border-charcoal/20 px-4 text-sm">Reply by email</a>
              <button type="button" onClick={() => void removeMessage(selectedMessage)} className="min-h-11 border border-charcoal/20 px-4 text-sm">Delete</button>
            </div>
          </section>
        )}
      </div>
    </main>
  )
}

export default AdminMessagesPage
