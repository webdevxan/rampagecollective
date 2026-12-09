import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AdminNavigation from '../../components/admin/AdminNavigation'
import ErrorNotice from '../../components/admin/ErrorNotice'
import {
  checkCollectionSlugAvailable,
  fetchCollectionEditorData,
  insertCollection,
  saveCollectionMemberships,
  slugifyCollection,
  updateCollection,
} from '../../lib/adminCatalog'
import { describeError } from '../../lib/getErrorMessage'

const emptyCollection = {
  name: '',
  slug: '',
  description: '',
  is_active: false,
  show_on_home: false,
}

const isDuplicateError = (error) =>
  error?.code === '23505' || /duplicate key|already exists|unique constraint/i.test(error?.message ?? '')

function AdminCollectionForm() {
  const { id } = useParams()
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const [form, setForm] = useState(emptyCollection)
  const [products, setProducts] = useState([])
  const [selectedIds, setSelectedIds] = useState([])
  const [collectionId, setCollectionId] = useState(id ?? null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [retry, setRetry] = useState(0)
  const [slugEdited, setSlugEdited] = useState(isEdit)
  const [search, setSearch] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [saveError, setSaveError] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      setNotFound(false)
      try {
        const data = await fetchCollectionEditorData(id)
        if (!active) return
        setProducts(data.products)
        setSelectedIds(data.memberIds)
        if (id && !data.collection) {
          setNotFound(true)
          return
        }
        if (data.collection) {
          setForm({
            name: data.collection.name ?? '',
            slug: data.collection.slug ?? '',
            description: data.collection.description ?? '',
            is_active: Boolean(data.collection.is_active),
            show_on_home: Boolean(data.collection.show_on_home),
          })
        } else {
          setForm(emptyCollection)
        }
      } catch (error) {
        if (active) setLoadError(describeError(error, 'Loading collection editor'))
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [id, retry])

  const visibleProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return products
    return products.filter((product) => product.name.toLocaleLowerCase().includes(query))
  }, [products, search])

  const updateField = (field, value) => {
    setFieldErrors({})
    setSaveError(null)
    setForm((current) => {
      const next = { ...current, [field]: value }
      if (field === 'name' && !slugEdited && !isEdit) next.slug = slugifyCollection(value)
      return next
    })
  }

  const updateSlug = (value) => {
    setSlugEdited(true)
    updateField('slug', value.toLowerCase().replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-'))
  }

  const handleSave = async (event) => {
    event.preventDefault()
    setSaveError(null)
    const errors = {}
    const name = form.name.trim()
    const slug = form.slug.trim()
    if (!name) errors.name = 'Collection name is required.'
    else if (name.length > 80) errors.name = 'Name must be 80 characters or fewer.'
    if (!slug) errors.slug = 'Slug is required.'
    else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      errors.slug = 'Use lowercase letters, numbers, and single hyphens only.'
    }
    if (form.description.length > 200) errors.description = 'Description must be 200 characters or fewer.'
    setFieldErrors(errors)
    if (Object.keys(errors).length) return

    setSaving(true)
    try {
      if (!await checkCollectionSlugAvailable(slug, collectionId)) {
        setFieldErrors({ slug: 'That slug is already in use. Choose a different slug.' })
        const description = describeError(
          Object.assign(new Error('Collection slug is already in use.'), { code: '23505' }),
          'Saving collection slug',
        )
        description.message = `That slug is already in use. Choose a different slug. ${description.message}`
        setSaveError(description)
        return
      }
      const payload = {
        name,
        slug,
        description: form.description.trim() || null,
        is_active: form.is_active,
        show_on_home: form.show_on_home,
      }
      let savedId = collectionId
      if (savedId) {
        await updateCollection(savedId, payload)
      } else {
        savedId = await insertCollection({
          ...payload,
          image_url: null,
        })
        setCollectionId(savedId)
      }
      try {
        await saveCollectionMemberships(savedId, selectedIds)
      } catch (error) {
        const description = describeError(error, 'Saving collection products')
        description.message = `The collection was saved, but saving its product memberships failed; some changes may already have been applied. ${description.message} Retry to finish saving.`
        setSaveError(description)
        return
      }
      navigate('/admin/collections', {
        replace: true,
        state: { message: 'Collection saved.' },
      })
    } catch (error) {
      if (isDuplicateError(error)) {
        setFieldErrors({ slug: 'That slug is already in use. Choose a different slug.' })
        const description = describeError(error, 'Saving collection slug')
        setSaveError({
          message: `That slug is already in use. Choose a different slug. ${description.message}`,
          details: description.details,
        })
      } else {
        setSaveError(describeError(error, collectionId ? 'Saving collection' : 'Creating collection'))
      }
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center bg-bone px-4 text-charcoal">Loading collection…</main>
  }

  return (
    <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-4xl">
        <AdminNavigation />
        <Link to="/admin/collections" className="inline-flex min-h-11 items-center text-sm text-muted underline underline-offset-4">Back to collections</Link>
        {loadError || notFound ? (
          <section className="mt-5 border border-charcoal/15 bg-white p-5 sm:p-8">
            {notFound ? (
              <p role="status" className="text-lg font-semibold">Collection not found.</p>
            ) : (
              <>
                <ErrorNotice error={loadError} />
                <button type="button" onClick={() => setRetry((value) => value + 1)} className="mt-4 min-h-11 border border-charcoal/20 px-4 text-sm font-medium">Try again</button>
              </>
            )}
          </section>
        ) : (
          <>
            <header className="mb-6 mt-4 border-b border-charcoal/15 pb-5">
              <p className="text-xs uppercase tracking-[0.2em] text-muted">Admin catalog</p>
              <h1 className="mt-2 text-3xl font-bold">{isEdit ? 'Edit collection' : 'Add collection'}</h1>
            </header>
            {saveError && <ErrorNotice error={saveError} className="mb-5" />}
            <form onSubmit={handleSave} noValidate className="space-y-5">
              <section className="space-y-5 border border-charcoal/15 bg-white p-4 sm:p-6">
                <div>
                  <label htmlFor="collection-name" className="mb-2 block text-sm font-medium">Name *</label>
                  <input
                    id="collection-name"
                    required
                    maxLength={80}
                    value={form.name}
                    onChange={(event) => updateField('name', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.name)}
                    className="h-11 w-full border border-charcoal/20 px-3 text-base"
                  />
                  {fieldErrors.name && <p role="alert" className="mt-1 text-sm">{fieldErrors.name}</p>}
                </div>
                <div>
                  <label htmlFor="collection-slug" className="mb-2 block text-sm font-medium">Slug *</label>
                  <input
                    id="collection-slug"
                    required
                    value={form.slug}
                    onChange={(event) => updateSlug(event.target.value)}
                    aria-invalid={Boolean(fieldErrors.slug)}
                    className="h-11 w-full border border-charcoal/20 px-3 text-base"
                  />
                  {fieldErrors.slug && <p role="alert" className="mt-1 text-sm">{fieldErrors.slug}</p>}
                  {isEdit && <p className="mt-2 text-sm text-muted">Changing the slug changes this collection’s URL.</p>}
                </div>
                <div>
                  <label htmlFor="collection-description" className="mb-2 block text-sm font-medium">Description</label>
                  <textarea
                    id="collection-description"
                    maxLength={200}
                    rows={3}
                    value={form.description}
                    onChange={(event) => updateField('description', event.target.value)}
                    aria-invalid={Boolean(fieldErrors.description)}
                    className="w-full border border-charcoal/20 px-3 py-2 text-base"
                  />
                  <p className="mt-1 text-xs text-muted">{form.description.length}/200</p>
                  {fieldErrors.description && <p role="alert" className="mt-1 text-sm">{fieldErrors.description}</p>}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex min-h-11 items-center gap-3 border border-charcoal/15 px-3 text-sm">
                    <input type="checkbox" checked={form.is_active} onChange={(event) => updateField('is_active', event.target.checked)} className="h-5 w-5 accent-charcoal" />
                    Active
                  </label>
                  <label className="flex min-h-11 items-center gap-3 border border-charcoal/15 px-3 text-sm">
                    <input type="checkbox" checked={form.show_on_home} onChange={(event) => updateField('show_on_home', event.target.checked)} className="h-5 w-5 accent-charcoal" />
                    Show on home page
                  </label>
                </div>
              </section>

              <section className="space-y-4 border border-charcoal/15 bg-white p-4 sm:p-6">
                <div>
                  <h2 className="text-xl font-semibold">Products in this collection</h2>
                  <p className="mt-1 text-sm text-muted">Draft products are included and labelled.</p>
                </div>
                <label htmlFor="collection-product-search" className="sr-only">Search products</label>
                <input
                  id="collection-product-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search products"
                  className="h-11 w-full border border-charcoal/20 px-3 text-base"
                />
                {products.length === 0 ? (
                  <p className="py-4 text-sm text-muted">No products available.</p>
                ) : visibleProducts.length === 0 ? (
                  <p className="py-4 text-sm text-muted">No products match your search.</p>
                ) : (
                  <ul className="max-h-[28rem] divide-y divide-charcoal/10 overflow-y-auto border-y border-charcoal/10">
                    {visibleProducts.map((product) => (
                      <li key={product.id}>
                        <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-sm">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(product.id)}
                            onChange={(event) => {
                              setSaveError(null)
                              setSelectedIds((current) => event.target.checked
                                ? [...current, product.id]
                                : current.filter((productId) => productId !== product.id))
                            }}
                            className="h-5 w-5 shrink-0 accent-charcoal"
                          />
                          <span className="min-w-0 break-words">{product.name}</span>
                          {!product.is_active && <span className="shrink-0 border border-charcoal/15 px-2 py-1 text-[10px] uppercase tracking-[0.1em]">Draft</span>}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <button type="submit" disabled={saving} className="min-h-11 w-full bg-charcoal px-5 text-sm font-medium uppercase tracking-[0.14em] text-bone disabled:opacity-50 sm:w-auto">
                {saving ? 'Saving…' : collectionId && !isEdit ? 'Retry save' : isEdit ? 'Save changes' : 'Create collection'}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  )
}

export default AdminCollectionForm
