import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import AdminNavigation from '../../components/admin/AdminNavigation'
import ErrorNotice from '../../components/admin/ErrorNotice'
import { describeError } from '../../lib/getErrorMessage'
import {
  fetchAdminProductOptions,
  fetchFeaturedProducts,
  renumberRecords,
  saveFeaturedOrder,
  setProductFeatured,
} from '../../lib/adminCatalog'
import { getPrimaryPhotoUrl } from '../../lib/adminProductPhotoUtils'

function AdminFeaturedPage() {
  const [featured, setFeatured] = useState([])
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [retry, setRetry] = useState(0)
  const [search, setSearch] = useState('')
  const [savingIds, setSavingIds] = useState(() => new Set())

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const [loadedFeatured, loadedProducts] = await Promise.all([
          fetchFeaturedProducts(),
          fetchAdminProductOptions(),
        ])
        if (active) {
          setFeatured(loadedFeatured)
          setProducts(loadedProducts)
        }
      } catch (error) {
        if (active) setLoadError(describeError(error, 'Loading featured products'))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [retry])

  const featuredIds = useMemo(() => new Set(featured.map(({ id }) => id)), [featured])
  const matches = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return products.filter(({ id }) => !featuredIds.has(id))
    return products.filter((product) =>
      !featuredIds.has(product.id) && product.name.toLocaleLowerCase().includes(query),
    )
  }, [featuredIds, products, search])

  const setSaving = (id, saving) => setSavingIds((current) => {
    const next = new Set(current)
    if (saving) next.add(id)
    else next.delete(id)
    return next
  })

  const moveProduct = async (index, offset) => {
    const destination = index + offset
    if (destination < 0 || destination >= featured.length) return
    const previous = featured
    const reordered = [...featured]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(destination, 0, moved)
    const next = renumberRecords(reordered, 'featured_order')
    setFeatured(next)
    setActionError(null)
    setSaving(moved.id, true)
    try {
      await saveFeaturedOrder(next)
    } catch (error) {
      let rollbackError = null
      try {
        await saveFeaturedOrder(previous)
      } catch (restoreError) {
        rollbackError = restoreError
      }
      setFeatured(previous)
      const description = describeError(error, 'Reordering featured products')
      description.message += ' The previous order was restored in this view.'
      if (rollbackError) {
        const restoreDescription = describeError(rollbackError, 'Restoring featured order')
        description.message += ` ${restoreDescription.message}`
        description.details += ` · ${restoreDescription.details}`
      }
      setActionError(description)
    } finally {
      setSaving(moved.id, false)
    }
  }

  const toggleFeatured = async (product, shouldFeature) => {
    if (savingIds.has(product.id)) return
    const previous = featured
    const next = shouldFeature
      ? [...featured, { ...product, is_featured: true, featured_order: featured.length + 1 }]
      : renumberRecords(featured.filter(({ id }) => id !== product.id), 'featured_order')
    setFeatured(next)
    setActionError(null)
    setSaving(product.id, true)
    try {
      await setProductFeatured(product.id, shouldFeature)
    } catch (error) {
      setFeatured(previous)
      const description = describeError(error, shouldFeature ? 'Featuring product' : 'Removing featured product')
      description.message += ' The previous list was restored in this view.'
      if (error.rollbackError) {
        const rollbackDescription = describeError(error.rollbackError, 'Restoring featured products')
        description.message += ` ${rollbackDescription.message}`
        description.details += ` · ${rollbackDescription.details}`
      }
      setActionError(description)
    } finally {
      setSaving(product.id, false)
    }
  }

  return (
    <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <AdminNavigation />
        <header className="mb-5 border-b border-charcoal/15 pb-5">
          <p className="text-xs uppercase tracking-[0.2em] text-muted">Admin catalog</p>
          <h1 className="mt-2 text-3xl font-bold">Featured products</h1>
          <p className="mt-3 max-w-3xl text-sm text-muted">The home page shows the first 6 featured products. Draft products are never shown to customers.</p>
        </header>

        {actionError && <ErrorNotice error={actionError} className="mb-5" />}
        {loading ? (
          <p role="status" className="border border-charcoal/15 bg-white p-8 text-center text-sm text-muted">Loading featured products…</p>
        ) : loadError ? (
          <section className="border border-charcoal/15 bg-white p-5">
            <ErrorNotice error={loadError} />
            <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-4 min-h-11 border border-charcoal/20 px-4 text-sm font-medium">Try again</button>
          </section>
        ) : (
          <div className="space-y-5">
            <section aria-label="Featured products list" className="space-y-3">
              {featured.length === 0 ? (
                <p className="border border-charcoal/15 bg-white p-6 text-center text-sm text-muted">No featured products yet. Search below to add products.</p>
              ) : featured.map((product, index) => (
                <article key={product.id} className="flex flex-col gap-3 border border-charcoal/15 bg-white p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {getPrimaryPhotoUrl(product) ? <img src={getPrimaryPhotoUrl(product)} alt="" className="h-14 w-14 shrink-0 border border-charcoal/10 object-cover" /> : <div aria-hidden="true" className="h-14 w-14 shrink-0 bg-bone" />}
                    <div className="min-w-0">
                      <Link to={`/admin/products/${product.id}/edit`} className="break-words font-semibold underline underline-offset-4">{product.name}</Link>
                      {!product.is_active && <span className="ml-2 inline-block border border-charcoal/15 px-2 py-1 text-[10px] uppercase tracking-[0.1em]">Draft</span>}
                      <p className="mt-1 text-xs text-muted">Featured position {index + 1}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" aria-label={`Move ${product.name} up`} disabled={index === 0 || savingIds.has(product.id)} onClick={() => void moveProduct(index, -1)} className="min-h-11 min-w-11 border border-charcoal/20 text-lg disabled:opacity-40">↑</button>
                    <button type="button" aria-label={`Move ${product.name} down`} disabled={index === featured.length - 1 || savingIds.has(product.id)} onClick={() => void moveProduct(index, 1)} className="min-h-11 min-w-11 border border-charcoal/20 text-lg disabled:opacity-40">↓</button>
                    <button type="button" disabled={savingIds.has(product.id)} onClick={() => void toggleFeatured(product, false)} className="min-h-11 border border-charcoal/20 px-4 text-sm font-medium disabled:opacity-50">{savingIds.has(product.id) ? 'Saving…' : 'Remove'}</button>
                  </div>
                </article>
              ))}
            </section>

            <section className="space-y-4 border border-charcoal/15 bg-white p-4 sm:p-6">
              <div>
                <h2 className="text-xl font-semibold">Add products</h2>
                <p className="mt-1 text-sm text-muted">Newly featured products are added to the end of the order.</p>
              </div>
              <label htmlFor="featured-product-search" className="sr-only">Search products to feature</label>
              <input id="featured-product-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products" className="h-11 w-full border border-charcoal/20 px-3 text-base" />
              {matches.length === 0 ? (
                <p className="py-3 text-sm text-muted">{search.trim() ? 'No unfeatured products match your search.' : 'No unfeatured products available.'}</p>
              ) : (
                <ul className="divide-y divide-charcoal/10 border-y border-charcoal/10">
                  {matches.map((product) => (
                    <li key={product.id} className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <Link to={`/admin/products/${product.id}/edit`} className="break-words text-sm font-medium underline underline-offset-4">{product.name}</Link>
                        {!product.is_active && <span className="ml-2 inline-block border border-charcoal/15 px-2 py-1 text-[10px] uppercase tracking-[0.1em]">Draft</span>}
                      </div>
                      <button type="button" disabled={savingIds.has(product.id)} onClick={() => void toggleFeatured(product, true)} className="min-h-11 border border-charcoal/20 px-4 text-sm font-medium disabled:opacity-50">{savingIds.has(product.id) ? 'Saving…' : 'Feature'}</button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  )
}

export default AdminFeaturedPage
