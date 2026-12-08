import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { describeError } from '../../lib/getErrorMessage'
import {
  buildSubscribersCsv,
  escapeSearchTerm,
  fetchAllSubscribers,
  formatAdminDate,
} from '../../lib/adminInbox'
import AdminNavigation from '../../components/admin/AdminNavigation'
import ErrorNotice from '../../components/admin/ErrorNotice'

const PAGE_SIZE = 25

function AdminSubscribersPage() {
  const [subscribers, setSubscribers] = useState([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState(null)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [actionStatus, setActionStatus] = useState('')
  const [bulkAction, setBulkAction] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const loadPage = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      let request = supabase
        .from('newsletter_subscribers')
        .select('id, email, source, created_at', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)

      if (debouncedSearch) {
        request = request.ilike('email', `%${escapeSearchTerm(debouncedSearch)}%`)
      }

      const { data, error, count } = await request
      if (error) throw error
      setSubscribers(data ?? [])
      setTotal(count ?? 0)
      if ((!data || data.length === 0) && page > 0 && (count ?? 0) <= page * PAGE_SIZE) {
        setPage(page - 1)
      }
    } catch (error) {
      setLoadError(describeError(error, 'Loading subscribers'))
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, page])

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true)
    setActionError(null)
    try {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
      const [allCount, recentCount] = await Promise.all([
        supabase.from('newsletter_subscribers').select('id', { count: 'exact', head: true }),
        supabase.from('newsletter_subscribers')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', sevenDaysAgo),
      ])
      if (allCount.error) throw allCount.error
      if (recentCount.error) throw recentCount.error

      const sourceCounts = {}
      let offset = 0
      while (true) {
        const { data, error } = await supabase
          .from('newsletter_subscribers')
          .select('source')
          .order('created_at', { ascending: false })
          .range(offset, offset + 999)
        if (error) throw error
        const rows = data ?? []
        rows.forEach(({ source }) => {
          const label = source || 'Unknown'
          sourceCounts[label] = (sourceCounts[label] ?? 0) + 1
        })
        if (rows.length < 1000) break
        offset += 1000
      }
      setSummary({
        total: allCount.count ?? 0,
        recent: recentCount.count ?? 0,
        sourceCounts,
      })
    } catch (error) {
      setActionError(describeError(error, 'Loading subscriber summary'))
    } finally {
      setSummaryLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadPage(), 0)
    return () => window.clearTimeout(timer)
  }, [loadPage, retryKey])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadSummary(), 0)
    return () => window.clearTimeout(timer)
  }, [loadSummary, retryKey])

  const copyAllEmails = async () => {
    setBulkAction('copy')
    setActionError(null)
    setActionStatus('')
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API is unavailable.')
      const allSubscribers = await fetchAllSubscribers(supabase)
      await navigator.clipboard.writeText(allSubscribers.map(({ email }) => email).join(','))
      setActionStatus(`Copied ${allSubscribers.length} emails`)
    } catch (error) {
      setActionError(describeError(error, 'Copying subscriber emails'))
    } finally {
      setBulkAction('')
    }
  }

  const downloadCsv = async () => {
    setBulkAction('download')
    setActionError(null)
    setActionStatus('')
    let objectUrl = ''
    try {
      const allSubscribers = await fetchAllSubscribers(supabase)
      const csv = buildSubscribersCsv(allSubscribers)
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = objectUrl
      link.download = `subscribers-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)
      objectUrl = ''
      setActionStatus(`Downloaded ${allSubscribers.length} subscribers`)
    } catch (error) {
      const description = describeError(error, 'Downloading subscriber CSV')
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl)
        } catch (cleanupError) {
          const cleanupDescription = describeError(cleanupError, 'Cleaning up CSV download')
          description.message = `${description.message} ${cleanupDescription.message}`
          description.details = `${description.details} · ${cleanupDescription.details}`
        }
      }
      setActionError(description)
    } finally {
      setBulkAction('')
    }
  }

  const removeSubscriber = async (subscriber) => {
    const confirmed = window.confirm(
      `Remove ${subscriber.email}? They won't be emailed unless they sign up again.`,
    )
    if (!confirmed) return

    setActionError(null)
    setActionStatus('')
    try {
      const { data, error } = await supabase
        .from('newsletter_subscribers')
        .delete()
        .eq('id', subscriber.id)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) setActionStatus('That subscriber was already removed.')
      await Promise.all([loadPage(), loadSummary()])
    } catch (error) {
      setActionError(describeError(error, 'Removing subscriber'))
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-screen-2xl">
        <header className="mb-6 border-b border-charcoal/15 pb-5">
          <h1 className="text-3xl font-bold">Subscribers</h1>
          <p className="mt-2 text-sm text-muted">Manage newsletter signups.</p>
        </header>
        <AdminNavigation />

        <section aria-label="Subscriber summary" className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <SummaryCard label="Total subscribers" value={summaryLoading ? '…' : summary?.total ?? 0} />
          <SummaryCard label="Joined in the last 7 days" value={summaryLoading ? '…' : summary?.recent ?? 0} />
          <div className="border border-charcoal/15 bg-white p-4 sm:p-5">
            <p className="text-xs uppercase tracking-[0.12em] text-muted">By source</p>
            {summaryLoading ? (
              <p className="mt-2 text-sm text-muted">Loading…</p>
            ) : Object.keys(summary?.sourceCounts ?? {}).length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {Object.entries(summary.sourceCounts).map(([source, count]) => (
                  <li key={source} className="flex justify-between gap-3">
                    <span className="break-all">{source}</span><span>{count}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">No sources yet</p>}
          </div>
        </section>

        {actionError && <ErrorNotice error={actionError} className="mb-4" />}
        {actionStatus && <p role="status" className="mb-4 border border-charcoal/15 bg-white p-3 text-sm">{actionStatus}</p>}

        <section className="border border-charcoal/15 bg-white p-4 sm:p-6">
          <div className="mb-5 flex flex-col gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-xl font-semibold">All subscribers <span className="text-sm font-normal text-muted">({total})</span></h2>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={copyAllEmails}
                  disabled={Boolean(bulkAction)}
                  className="min-h-11 border border-charcoal/20 px-4 text-sm disabled:opacity-50"
                >
                  {bulkAction === 'copy' ? 'Copying…' : 'Copy all emails'}
                </button>
                <button
                  type="button"
                  onClick={downloadCsv}
                  disabled={Boolean(bulkAction)}
                  className="min-h-11 border border-charcoal/20 px-4 text-sm disabled:opacity-50"
                >
                  {bulkAction === 'download' ? 'Preparing…' : 'Download CSV'}
                </button>
              </div>
            </div>
            <label htmlFor="subscriber-search" className="sr-only">Search by email</label>
            <input
              id="subscriber-search"
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(0)
              }}
              placeholder="Search email"
              className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none sm:max-w-sm"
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
            <p className="py-12 text-center text-sm text-muted">Loading subscribers…</p>
          ) : subscribers.length === 0 ? (
            <p className="py-12 text-center text-muted">
              {debouncedSearch ? 'No subscribers match your search.' : 'No subscribers yet.'}
            </p>
          ) : (
            <>
              <div className="space-y-3 lg:hidden">
                {subscribers.map((subscriber) => (
                  <article key={subscriber.id} className="border border-charcoal/15 p-4">
                    <p className="break-all font-medium">{subscriber.email}</p>
                    <p className="mt-2 text-sm text-muted">Source: {subscriber.source || 'Unknown'}</p>
                    <p className="mt-1 text-sm text-muted">{formatAdminDate(subscriber.created_at)}</p>
                    <button
                      type="button"
                      onClick={() => removeSubscriber(subscriber)}
                      className="mt-3 min-h-11 border border-charcoal/20 px-4 text-sm"
                    >
                      Delete
                    </button>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[640px] text-left">
                  <thead>
                    <tr className="border-b border-charcoal/15 text-xs uppercase tracking-[0.12em] text-muted">
                      <th className="py-3 pr-4 font-medium">Email</th>
                      <th className="py-3 pr-4 font-medium">Source</th>
                      <th className="py-3 pr-4 font-medium">Date</th>
                      <th className="py-3 font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-charcoal/10">
                    {subscribers.map((subscriber) => (
                      <tr key={subscriber.id}>
                        <td className="break-all py-3 pr-4">{subscriber.email}</td>
                        <td className="py-3 pr-4">{subscriber.source || 'Unknown'}</td>
                        <td className="py-3 pr-4 text-sm text-muted">{formatAdminDate(subscriber.created_at)}</td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={() => removeSubscriber(subscriber)}
                            className="min-h-11 border border-charcoal/20 px-4 text-sm"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageCount={pageCount} onPageChange={setPage} />
            </>
          )}
        </section>
      </div>
    </main>
  )
}

function SummaryCard({ label, value }) {
  return (
    <div className="border border-charcoal/15 bg-white p-4 sm:p-5">
      <p className="text-xs uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  )
}

function Pagination({ page, pageCount, onPageChange }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-charcoal/10 pt-4">
      <p className="text-sm text-muted">Page {page + 1} of {pageCount}</p>
      <div className="flex gap-2">
        <button type="button" disabled={page === 0} onClick={() => onPageChange(page - 1)} className="min-h-11 border border-charcoal/20 px-4 disabled:opacity-40">Previous</button>
        <button type="button" disabled={page + 1 >= pageCount} onClick={() => onPageChange(page + 1)} className="min-h-11 border border-charcoal/20 px-4 disabled:opacity-40">Next</button>
      </div>
    </div>
  )
}

export default AdminSubscribersPage
