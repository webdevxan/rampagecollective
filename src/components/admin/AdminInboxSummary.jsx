import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { describeError } from '../../lib/getErrorMessage'
import ErrorNotice from './ErrorNotice'

function AdminInboxSummary() {
  const [counts, setCounts] = useState(null)
  const [error, setError] = useState(null)

  const loadCounts = useCallback(async () => {
    try {
      const [messages, subscribers] = await Promise.all([
        supabase.from('contact_messages').select('id', { count: 'exact', head: true }).eq('status', 'new'),
        supabase.from('newsletter_subscribers').select('id', { count: 'exact', head: true }),
      ])
      if (messages.error) throw messages.error
      if (subscribers.error) throw subscribers.error
      setCounts({ messages: messages.count ?? 0, subscribers: subscribers.count ?? 0 })
      setError(null)
    } catch (loadError) {
      setError(describeError(loadError, 'Loading inbox summary'))
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCounts(), 0)
    window.addEventListener('admin:messages-updated', loadCounts)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('admin:messages-updated', loadCounts)
    }
  }, [loadCounts])

  return (
    <section aria-label="Inbox summary" className="mb-8 border border-charcoal/15 bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Inbox</h2>
        <button type="button" onClick={() => void loadCounts()} className="min-h-11 px-3 text-sm underline">
          Refresh
        </button>
      </div>
      {error ? (
        <ErrorNotice error={error} />
      ) : counts ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/admin/messages" className="min-h-11 border border-charcoal/15 p-3 hover:border-charcoal">
            <span className="text-sm text-muted">New messages</span>
            <span className="ml-2 font-semibold">{counts.messages}</span>
          </Link>
          <Link to="/admin/subscribers" className="min-h-11 border border-charcoal/15 p-3 hover:border-charcoal">
            <span className="text-sm text-muted">Subscribers</span>
            <span className="ml-2 font-semibold">{counts.subscribers}</span>
          </Link>
        </div>
      ) : (
        <p className="text-sm text-muted">Loading inbox counts…</p>
      )}
    </section>
  )
}

export default AdminInboxSummary
