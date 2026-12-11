import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import {
  fetchAdminProducts,
  saveProductActiveStatus,
  saveVariantStock,
} from '../../lib/adminInventory'
import { setProductFeatured } from '../../lib/adminCatalog'
import { formatPrice } from '../../lib/products'
import { describeError, isExpiredSessionError } from '../../lib/getErrorMessage'
import ErrorNotice from '../../components/admin/ErrorNotice'
import { useAdminErrors } from '../../components/admin/AdminErrorProvider'
import AdminNavigation from '../../components/admin/AdminNavigation'
import AdminInboxSummary from '../../components/admin/AdminInboxSummary'
import { getPrimaryPhotoUrl } from '../../lib/adminProductPhotoUtils'

const isLowStock = (variant) => {
  const quantity = Number(variant.stock_quantity ?? 0)
  return quantity > 0 && quantity <= Number(variant.low_stock_threshold ?? 0)
}

const getVariantLabel = (variant) => {
  const size = variant.size?.trim() ?? ''
  const color = variant.color?.trim() ?? ''
  if (size && color) return `${size} / ${color}`
  return size || color || 'Standard'
}

const getVariantPrice = (product, variant) =>
  variant.price_override_cents ?? product.base_price_cents

function StockControl({ variant, onSave }) {
  const { showError, showSuccess } = useAdminErrors()
  const savedQuantity = Number(variant.stock_quantity ?? 0)
  const [value, setValue] = useState(String(savedQuantity))
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')

  const saveValue = async (quantity) => {
    if (saving) return
    setSaving(true)
    setStatus('Saving…')

    try {
      await onSave(variant.id, quantity)
      setValue(String(quantity))
      setStatus('Saved')
      showSuccess('Stock updated.')
      window.setTimeout(() => setStatus(''), 2000)
    } catch (error) {
      setValue(String(savedQuantity))
      setStatus('')
      showError(error, 'Updating stock', 'The previous value was restored.')
    } finally {
      setSaving(false)
    }
  }

  const commitInput = () => {
    if (!/^\d+$/.test(value)) {
      setValue(String(savedQuantity))
      return
    }

    const quantity = Number(value)
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100000) {
      setValue(String(savedQuantity))
      return
    }

    if (quantity !== savedQuantity) {
      saveValue(quantity)
    }
  }

  const adjustQuantity = (change) => {
    const inputQuantity = /^\d+$/.test(value) ? Number(value) : savedQuantity
    const nextQuantity = Math.min(100000, Math.max(0, inputQuantity + change))
    setValue(String(nextQuantity))
    saveValue(nextQuantity)
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjustQuantity(-1)}
          disabled={saving || Number(value) <= 0}
          aria-label={`Decrease ${getVariantLabel(variant)} stock`}
          className="h-11 w-11 shrink-0 border border-charcoal/20 bg-white text-xl text-charcoal disabled:cursor-not-allowed disabled:opacity-40"
        >
          −
        </button>
        <input
          type="number"
          min="0"
          max="100000"
          step="1"
          inputMode="numeric"
          aria-label={`${getVariantLabel(variant)} stock quantity`}
          value={value}
          disabled={saving}
          onChange={(event) => setValue(event.target.value)}
          onBlur={commitInput}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
          className="h-11 w-20 border border-charcoal/20 bg-white px-2 text-center text-base text-charcoal disabled:opacity-60"
        />
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjustQuantity(1)}
          disabled={saving || Number(value) >= 100000}
          aria-label={`Increase ${getVariantLabel(variant)} stock`}
          className="h-11 w-11 shrink-0 border border-charcoal/20 bg-white text-xl text-charcoal disabled:cursor-not-allowed disabled:opacity-40"
        >
          +
        </button>
      </div>
      {status && (
        <span
          role={status === 'Saved' ? 'status' : status === 'Saving…' ? 'status' : 'alert'}
          className={`max-w-56 text-xs ${status === 'Saved' ? 'text-muted' : 'text-charcoal'}`}
        >
          {status}
        </span>
      )}
    </div>
  )
}

function VariantRows({ product, onSaveStock }) {
  const variants = product.product_variants ?? []

  if (variants.length === 0) {
    return <p className="py-3 text-sm text-muted">No variants</p>
  }

  return (
    <div className="divide-y divide-charcoal/10">
      {variants.map((variant) => {
        const quantity = Number(variant.stock_quantity ?? 0)
        const badge = quantity === 0 ? 'Sold out' : isLowStock(variant) ? 'Low stock' : ''

        return (
          <div
            key={variant.id}
            className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="font-medium text-charcoal">{getVariantLabel(variant)}</span>
              <span className="text-sm text-muted">{formatPrice(getVariantPrice(product, variant))}</span>
              {badge && (
                <span className="border border-charcoal/15 px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-charcoal">
                  {badge}
                </span>
              )}
            </div>
            <StockControl variant={variant} onSave={onSaveStock} />
          </div>
        )
      })}
    </div>
  )
}

function ProductIdentity({ product }) {
  const image = getPrimaryPhotoUrl(product)

  return (
    <div className="flex min-w-0 items-center gap-3">
      {image ? (
        <img
          src={image}
          alt=""
          className="h-16 w-16 shrink-0 border border-charcoal/10 object-cover"
        />
      ) : (
        <div aria-hidden="true" className="h-16 w-16 shrink-0 bg-[#e8e4df]" />
      )}
      <Link
        to={`/admin/products/${product.id}/edit`}
        className="break-words font-semibold text-charcoal underline decoration-charcoal/20 underline-offset-4 hover:decoration-charcoal"
      >
        {product.name}
      </Link>
    </div>
  )
}

function ProductStatusControls({ product, activeSaving, onToggleActive }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="border border-charcoal/15 px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-charcoal">
        {product.is_active ? 'Active' : 'Draft'}
      </span>
      <button
        type="button"
        onClick={() => onToggleActive(product)}
        disabled={activeSaving}
        aria-label={`${product.is_active ? 'Set draft' : 'Activate'} ${product.name}`}
        className="min-h-11 border border-charcoal/20 px-3 text-xs font-medium text-charcoal disabled:cursor-not-allowed disabled:opacity-50"
      >
        {activeSaving ? 'Saving…' : product.is_active ? 'Set draft' : 'Activate'}
      </button>
    </div>
  )
}

function FeaturedControl({ product, saving, onToggle }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {product.is_featured && (
        <span className="border border-charcoal/15 bg-bone px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em]">
          Featured
        </span>
      )}
      <button
        type="button"
        onClick={() => onToggle(product)}
        disabled={saving}
        aria-label={`${product.is_featured ? 'Remove from featured' : 'Feature'} ${product.name}`}
        aria-pressed={Boolean(product.is_featured)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center border border-charcoal/20 px-3 text-xl disabled:opacity-50"
      >
        {saving ? '…' : product.is_featured ? '★' : '☆'}
      </button>
    </div>
  )
}

function DesktopVariantTable({ product, onSaveStock }) {
  const variants = product.product_variants ?? []

  if (variants.length === 0) {
    return <p className="py-3 text-sm text-muted">No variants</p>
  }

  return (
    <table className="w-full text-left">
      <thead>
        <tr className="border-b border-charcoal/10 text-xs uppercase tracking-[0.1em] text-muted">
          <th className="py-2 pr-3 font-medium">Variant</th>
          <th className="py-2 pr-3 font-medium">Effective price</th>
          <th className="py-2 font-medium">Stock</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-charcoal/10">
        {variants.map((variant) => {
          const quantity = Number(variant.stock_quantity ?? 0)
          const badge = quantity === 0 ? 'Sold out' : isLowStock(variant) ? 'Low stock' : ''

          return (
            <tr key={variant.id} className="align-top">
              <td className="py-3 pr-3 font-medium">{getVariantLabel(variant)}</td>
              <td className="py-3 pr-3 text-sm text-muted">{formatPrice(getVariantPrice(product, variant))}</td>
              <td className="py-3">
                <div className="flex flex-wrap items-start gap-3">
                  {badge && (
                    <span className="mt-1 border border-charcoal/15 px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em]">
                      {badge}
                    </span>
                  )}
                  <StockControl variant={variant} onSave={onSaveStock} />
                </div>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function AdminDashboardPage() {
  const { user, signOut } = useAuth()
  const { showError, showSuccess } = useAdminErrors()
  const location = useLocation()
  const navigate = useNavigate()
  const [dismissedWarningLocationKey, setDismissedWarningLocationKey] = useState('')
  const [products, setProducts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [loadErrorDismissed, setLoadErrorDismissed] = useState(false)
  const [search, setSearch] = useState('')
  const [activeSavingIds, setActiveSavingIds] = useState(() => new Set())
  const [featuredSavingIds, setFeaturedSavingIds] = useState(() => new Set())
  const [featuredError, setFeaturedError] = useState(null)
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true

    const loadProducts = async () => {
      setLoading(true)
      setLoadError(null)
      setLoadErrorDismissed(false)

      try {
        const records = await fetchAdminProducts()
        if (active) setProducts(records)
      } catch (error) {
        if (active) {
          const description = describeError(error, 'Loading inventory')
          setLoadError(description)
          if (isExpiredSessionError(error)) showError(error, 'Loading inventory')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadProducts()

    return () => {
      active = false
    }
  }, [retryKey, showError])

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return products
    return products.filter((product) => product.name.toLocaleLowerCase().includes(query))
  }, [products, search])

  const summary = useMemo(() => {
    const variants = products.flatMap((product) => product.product_variants ?? [])
    return {
      total: products.length,
      active: products.filter((product) => product.is_active).length,
      lowStock: variants.filter(isLowStock).length,
      soldOut: variants.filter((variant) => Number(variant.stock_quantity ?? 0) === 0).length,
    }
  }, [products])

  const handleSignOut = async () => {
    try {
      const { error } = await signOut()
      if (error) {
        showError(error, 'Signing out')
        return
      }
      showSuccess('Signed out.')
      navigate('/admin/login', { replace: true })
    } catch (error) {
      showError(error, 'Signing out')
    }
  }

  const handleToggleActive = async (product) => {
    if (activeSavingIds.has(product.id)) return

    const nextActive = !product.is_active
    setProducts((current) => current.map((item) =>
      item.id === product.id ? { ...item, is_active: nextActive } : item,
    ))
    setActiveSavingIds((current) => new Set(current).add(product.id))

    try {
      await saveProductActiveStatus(product.id, nextActive)
      showSuccess('Product status updated.')
    } catch (error) {
      setProducts((current) => current.map((item) =>
        item.id === product.id ? { ...item, is_active: product.is_active } : item,
      ))
      showError(error, 'Updating product status', 'The previous value was restored.')
    } finally {
      setActiveSavingIds((current) => {
        const next = new Set(current)
        next.delete(product.id)
        return next
      })
    }
  }

  const handleSaveStock = async (variantId, stockQuantity) => {
    const previousQuantity = products
      .flatMap((product) => product.product_variants ?? [])
      .find((variant) => variant.id === variantId)?.stock_quantity

    setProducts((current) => current.map((product) => ({
      ...product,
      product_variants: (product.product_variants ?? []).map((variant) =>
        variant.id === variantId ? { ...variant, stock_quantity: stockQuantity } : variant,
      ),
    })))

    try {
      await saveVariantStock(variantId, stockQuantity)
    } catch (error) {
      setProducts((current) => current.map((product) => ({
        ...product,
        product_variants: (product.product_variants ?? []).map((variant) =>
          variant.id === variantId
            ? { ...variant, stock_quantity: previousQuantity }
            : variant,
        ),
      })))
      throw error
    }
  }

  const handleToggleFeatured = async (product) => {
    if (featuredSavingIds.has(product.id)) return
    const nextFeatured = !product.is_featured
    setFeaturedError(null)
    setProducts((current) => current.map((item) =>
      item.id === product.id
        ? { ...item, is_featured: nextFeatured, featured_order: nextFeatured ? item.featured_order : null }
        : item,
    ))
    setFeaturedSavingIds((current) => new Set(current).add(product.id))
    try {
      await setProductFeatured(product.id, nextFeatured)
      showSuccess(nextFeatured ? 'Product featured.' : 'Product removed from featured.')
    } catch (error) {
      setProducts((current) => current.map((item) =>
        item.id === product.id
          ? { ...item, is_featured: product.is_featured, featured_order: product.featured_order }
          : item,
      ))
      const description = describeError(error, nextFeatured ? 'Featuring product' : 'Removing featured product')
      description.message += ' The previous value was restored.'
      if (error.rollbackError) {
        const rollbackDescription = describeError(error.rollbackError, 'Restoring featured products')
        description.message += ` ${rollbackDescription.message}`
        description.details += ` · ${rollbackDescription.details}`
      }
      setFeaturedError(description)
    } finally {
      setFeaturedSavingIds((current) => {
        const next = new Set(current)
        next.delete(product.id)
        return next
      })
    }
  }

  return (
    <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-screen-2xl">
        <header className="mb-8 flex flex-col gap-5 border-b border-charcoal/15 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-3xl font-bold">Admin</h1>
            <p className="mt-2 break-all text-sm text-muted">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="min-h-11 w-full bg-charcoal px-5 text-sm font-medium uppercase tracking-[0.18em] text-bone sm:w-auto"
          >
            Sign out
          </button>
        </header>

        <AdminNavigation />

        {location.state?.message && (
          <p role="status" className="mb-6 border border-charcoal/15 bg-white p-4 text-sm">
            {location.state.message}
          </p>
        )}
        {location.state?.warning && dismissedWarningLocationKey !== location.key && (
          <ErrorNotice
            error={location.state.warning}
            onDismiss={() => setDismissedWarningLocationKey(location.key)}
            className="mb-6"
          />
        )}

        <section aria-label="Inventory summary" className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Total products', summary.total],
            ['Active products', summary.active],
            ['Variants at low stock', summary.lowStock],
            ['Variants sold out', summary.soldOut],
          ].map(([label, count]) => (
            <div key={label} className="border border-charcoal/15 bg-white p-4 sm:p-5">
              <p className="text-xs uppercase tracking-[0.12em] text-muted">{label}</p>
              <p className="mt-2 text-2xl font-semibold text-charcoal">{count}</p>
            </div>
          ))}
        </section>

        <AdminInboxSummary />

        <section className="border border-charcoal/15 bg-white p-4 sm:p-6">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-2xl font-bold">Inventory</h2>
              <p className="mt-1 text-sm text-muted">Manage products, variants, and stock.</p>
            </div>
            <Link
              to="/admin/products/new"
              className="inline-flex min-h-11 w-full items-center justify-center bg-charcoal px-5 text-sm font-medium uppercase tracking-[0.16em] text-bone sm:w-auto"
            >
              Add product
            </Link>
          </div>

          {featuredError && <ErrorNotice error={featuredError} className="mb-5" />}
          <label htmlFor="inventory-search" className="sr-only">Search products</label>
          <input
            id="inventory-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products"
            className="mb-6 h-11 w-full border border-charcoal/20 bg-white px-3 text-base text-charcoal placeholder:text-muted focus:border-charcoal focus:outline-none sm:max-w-sm"
          />

          {loading ? (
            <div className="py-12 text-center text-sm uppercase tracking-[0.2em] text-muted">
              Loading inventory…
            </div>
          ) : loadError ? (
            <div className="py-10">
              {!loadErrorDismissed && (
                <ErrorNotice
                  error={loadError}
                  onDismiss={() => setLoadErrorDismissed(true)}
                  className="text-left"
                />
              )}
              <button
                type="button"
                onClick={() => setRetryKey((key) => key + 1)}
                className="mt-5 min-h-11 border border-charcoal/20 px-5 text-sm font-medium"
              >
                Try again
              </button>
            </div>
          ) : products.length === 0 ? (
            <p className="py-12 text-center text-muted">No products yet</p>
          ) : filteredProducts.length === 0 ? (
            <p className="py-12 text-center text-muted">No products match your search.</p>
          ) : (
            <>
              <div className="space-y-4 lg:hidden">
                {filteredProducts.map((product) => (
                  <article key={product.id} className="border border-charcoal/15 p-4">
                    <div className="grid gap-3">
                      <ProductIdentity product={product} />
                      <p className="text-sm text-muted">{product.categories?.name ?? 'Uncategorized'}</p>
                      <ProductStatusControls
                        product={product}
                        activeSaving={activeSavingIds.has(product.id)}
                        onToggleActive={handleToggleActive}
                      />
                      <FeaturedControl
                        product={product}
                        saving={featuredSavingIds.has(product.id)}
                        onToggle={handleToggleFeatured}
                      />
                      <p className="font-medium text-charcoal">{formatPrice(product.base_price_cents)}</p>
                    </div>
                    <div className="mt-4 border-t border-charcoal/10 pt-2">
                      <VariantRows product={product} onSaveStock={handleSaveStock} />
                    </div>
                  </article>
                ))}
              </div>

              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[900px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-charcoal/20 text-xs uppercase tracking-[0.12em] text-muted">
                      <th className="py-3 pr-4 font-medium">Product</th>
                      <th className="py-3 pr-4 font-medium">Category</th>
                      <th className="py-3 pr-4 font-medium">Status</th>
                      <th className="py-3 pr-4 font-medium">Featured</th>
                      <th className="py-3 pr-4 font-medium">Base price</th>
                      <th className="py-3 font-medium">Variants</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((product) => (
                      <tr key={product.id} className="border-b border-charcoal/10 align-top">
                        <td className="py-4 pr-4">
                          <ProductIdentity product={product} />
                        </td>
                        <td className="py-4 pr-4 text-sm text-muted">
                          {product.categories?.name ?? 'Uncategorized'}
                        </td>
                        <td className="py-4 pr-4">
                          <ProductStatusControls
                            product={product}
                            activeSaving={activeSavingIds.has(product.id)}
                            onToggleActive={handleToggleActive}
                          />
                        </td>
                        <td className="py-4 pr-4">
                          <FeaturedControl
                            product={product}
                            saving={featuredSavingIds.has(product.id)}
                            onToggle={handleToggleFeatured}
                          />
                        </td>
                        <td className="py-4 pr-4 font-medium">{formatPrice(product.base_price_cents)}</td>
                        <td className="py-2">
                          <DesktopVariantTable product={product} onSaveStock={handleSaveStock} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}

export default AdminDashboardPage
