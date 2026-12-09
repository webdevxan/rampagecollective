import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AdminNavigation from '../../components/admin/AdminNavigation'
import ErrorNotice from '../../components/admin/ErrorNotice'
import { describeError } from '../../lib/getErrorMessage'
import {
  deleteCollection,
  fetchAdminCollections,
  renumberRecords,
  saveCollectionField,
  saveCollectionOrder,
} from '../../lib/adminCatalog'

function AdminCollectionsPage() {
  const [collections, setCollections] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [retry, setRetry] = useState(0)
  const [savingIds, setSavingIds] = useState(() => new Set())

  const loadCollections = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      setCollections(await fetchAdminCollections())
    } catch (error) {
      setLoadError(describeError(error, 'Loading collections'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadCollections(), 0)
    return () => window.clearTimeout(timer)
  }, [loadCollections, retry])

  const setSaving = (id, saving) => setSavingIds((current) => {
    const next = new Set(current)
    if (saving) next.add(id)
    else next.delete(id)
    return next
  })

  const toggleField = async (collection, field) => {
    if (savingIds.has(collection.id)) return
    const previous = collection[field]
    const nextValue = !previous
    setActionError(null)
    setCollections((current) => current.map((item) =>
      item.id === collection.id ? { ...item, [field]: nextValue } : item,
    ))
    setSaving(collection.id, true)
    try {
      await saveCollectionField(collection.id, field, nextValue)
    } catch (error) {
      setCollections((current) => current.map((item) =>
        item.id === collection.id ? { ...item, [field]: previous } : item,
      ))
      const description = describeError(error, `Updating collection ${field === 'is_active' ? 'status' : 'home page setting'}`)
      description.message += ' The previous value was restored.'
      setActionError(description)
    } finally {
      setSaving(collection.id, false)
    }
  }

  const moveCollection = async (index, offset) => {
    const destination = index + offset
    if (destination < 0 || destination >= collections.length) return
    const previous = collections
    const reordered = [...collections]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(destination, 0, moved)
    const next = renumberRecords(reordered, 'display_order')
    setActionError(null)
    setCollections(next)
    setSaving(moved.id, true)
    try {
      await saveCollectionOrder(next)
    } catch (error) {
      let rollbackError = null
      try {
        await saveCollectionOrder(previous)
      } catch (restoreError) {
        rollbackError = restoreError
      }
      setCollections(previous)
      const description = describeError(error, 'Reordering collections')
      description.message += ' The previous order was restored in this view.'
      if (rollbackError) {
        const restoreDescription = describeError(rollbackError, 'Restoring collection order')
        description.message += ` ${restoreDescription.message}`
        description.details += ` · ${restoreDescription.details}`
      }
      setActionError(description)
    } finally {
      setSaving(moved.id, false)
    }
  }

  const removeCollection = async (collection) => {
    const confirmed = window.confirm(
      `Delete "${collection.name}"? Products are NOT deleted; they are only removed from this collection.`,
    )
    if (!confirmed || savingIds.has(collection.id)) return

    const previous = collections
    const next = renumberRecords(
      collections.filter((item) => item.id !== collection.id),
      'display_order',
    )
    setActionError(null)
    setCollections(next)
    setSaving(collection.id, true)
    try {
      await saveCollectionOrder(next)
      await deleteCollection(collection.id)
    } catch (error) {
      let rollbackError = null
      try {
        await saveCollectionOrder(previous)
      } catch (restoreError) {
        rollbackError = restoreError
      }
      setCollections(previous)
      const description = describeError(error, 'Deleting collection')
      description.message += ' The previous list was restored in this view.'
      if (rollbackError) {
        const restoreDescription = describeError(rollbackError, 'Restoring collection order')
        description.message += ` ${restoreDescription.message}`
        description.details += ` · ${restoreDescription.details}`
      }
      if (error.restoreError) {
        const restoreDescription = describeError(error.restoreError, 'Restoring collection products')
        description.message += ` ${restoreDescription.message}`
        description.details += ` · ${restoreDescription.details}`
      }
      setActionError(description)
    } finally {
      setSaving(collection.id, false)
    }
  }

  return (
    <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <AdminNavigation />
        <header className="mb-6 flex flex-col gap-4 border-b border-charcoal/15 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">Admin catalog</p>
            <h1 className="mt-2 text-3xl font-bold">Collections</h1>
          </div>
          <Link
            to="/admin/collections/new"
            className="inline-flex min-h-11 w-full items-center justify-center bg-charcoal px-5 text-sm font-medium uppercase tracking-[0.14em] text-bone sm:w-auto"
          >
            Add collection
          </Link>
        </header>

        {actionError && <ErrorNotice error={actionError} className="mb-5" />}
        <section aria-label="Collections list" className="space-y-3">
          {loading ? (
            <p role="status" className="border border-charcoal/15 bg-white p-8 text-center text-sm text-muted">Loading collections…</p>
          ) : loadError ? (
            <div className="border border-charcoal/15 bg-white p-5">
              <ErrorNotice error={loadError} />
              <button
                type="button"
                onClick={() => setRetry((value) => value + 1)}
                className="mt-4 min-h-11 border border-charcoal/20 px-4 text-sm font-medium"
              >
                Try again
              </button>
            </div>
          ) : collections.length === 0 ? (
            <p className="border border-charcoal/15 bg-white p-8 text-center text-sm text-muted">No collections yet. Add one to get started.</p>
          ) : collections.map((collection, index) => (
            <article key={collection.id} className="grid gap-4 border border-charcoal/15 bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5">
              <div className="min-w-0">
                <h2 className="break-words text-lg font-semibold">{collection.name}</h2>
                <p className="break-all text-sm text-muted">{collection.slug}</p>
                <p className="mt-2 text-sm text-muted">{collection.product_count} {collection.product_count === 1 ? 'product' : 'products'}</p>
              </div>
              <div className="grid gap-2 sm:justify-items-end">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={collection.is_active}
                    disabled={savingIds.has(collection.id)}
                    onClick={() => void toggleField(collection, 'is_active')}
                    className="min-h-11 border border-charcoal/20 px-3 text-xs font-medium disabled:opacity-50"
                  >
                    {collection.is_active ? 'Active' : 'Inactive'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={collection.show_on_home}
                    disabled={savingIds.has(collection.id)}
                    onClick={() => void toggleField(collection, 'show_on_home')}
                    className="min-h-11 border border-charcoal/20 px-3 text-xs font-medium disabled:opacity-50"
                  >
                    {collection.show_on_home ? 'Shown on home' : 'Not on home'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${collection.name} up`}
                    disabled={index === 0 || savingIds.has(collection.id)}
                    onClick={() => void moveCollection(index, -1)}
                    className="min-h-11 min-w-11 border border-charcoal/20 text-lg disabled:opacity-40"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${collection.name} down`}
                    disabled={index === collections.length - 1 || savingIds.has(collection.id)}
                    onClick={() => void moveCollection(index, 1)}
                    className="min-h-11 min-w-11 border border-charcoal/20 text-lg disabled:opacity-40"
                  >
                    ↓
                  </button>
                  <Link
                    to={`/admin/collections/${collection.id}/edit`}
                    className="inline-flex min-h-11 items-center border border-charcoal/20 px-3 text-sm font-medium"
                  >
                    Edit
                  </Link>
                  <button
                    type="button"
                    disabled={savingIds.has(collection.id)}
                    onClick={() => void removeCollection(collection)}
                    className="min-h-11 border border-charcoal/20 px-3 text-sm font-medium disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>
      </div>
    </main>
  )
}

export default AdminCollectionsPage
