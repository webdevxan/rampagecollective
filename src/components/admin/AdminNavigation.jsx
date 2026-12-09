import { useCallback, useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { describeError } from '../../lib/getErrorMessage'
import ErrorNotice from './ErrorNotice'

function AdminNavigation() {
  const [unreadCount, setUnreadCount] = useState(null)
  const [error, setError] = useState(null)

  const loadUnreadCount = useCallback(async () => {
    try {
      const { count, error: countError } = await supabase
        .from('contact_messages')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'new')
      if (countError) throw countError
      setUnreadCount(count ?? 0)
      setError(null)
    } catch (loadError) {
      setError(describeError(loadError, 'Loading unread message count'))
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadUnreadCount(), 0)
    window.addEventListener('admin:messages-updated', loadUnreadCount)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('admin:messages-updated', loadUnreadCount)
    }
  }, [loadUnreadCount])

  const links = [
    { label: 'Dashboard', to: '/admin', end: true },
    { label: 'Collections', to: '/admin/collections' },
    { label: 'Featured', to: '/admin/featured' },
    { label: 'Subscribers', to: '/admin/subscribers' },
    { label: 'Messages', to: '/admin/messages', count: unreadCount },
  ]

  return (
    <div className="mb-6">
      {error && (
        <div className="mb-3">
          <ErrorNotice error={error} />
          <button
            type="button"
            onClick={() => void loadUnreadCount()}
            className="mt-2 min-h-11 border border-charcoal/20 px-4 text-sm"
          >
            Retry count
          </button>
        </div>
      )}
      <nav aria-label="Admin navigation" className="flex flex-wrap gap-2 border-b border-charcoal/15 pb-4">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) =>
              `inline-flex min-h-11 items-center gap-2 border px-4 text-sm font-medium ${
                isActive ? 'border-charcoal bg-charcoal text-bone' : 'border-charcoal/20 bg-white text-charcoal'
              }`
            }
          >
            {link.label}
            {link.count != null && (
              <span className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-full bg-bone px-1 text-xs text-charcoal">
                {link.count}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}

export default AdminNavigation
