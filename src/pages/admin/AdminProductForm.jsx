import { useEffect, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate } from 'react-router-dom'
import {
  deleteProduct,
  fetchProductEditorCategories,
  fetchProductForEditing,
  fetchProductImages,
  insertProduct,
  insertProductCategory,
  insertProductVariants,
  deleteProductImages,
  saveProductImages,
  syncProductVariants,
  updateProduct,
} from '../../lib/adminProductEditor'
import { formatPrice } from '../../lib/products'
import { describeError, isExpiredSessionError } from '../../lib/getErrorMessage'
import {
  fetchCollectionEditorData,
  fetchProductCollectionIds,
  saveProductCollectionMemberships,
} from '../../lib/adminCatalog'
import ErrorNotice from '../../components/admin/ErrorNotice'
import { useAdminErrors } from '../../components/admin/AdminErrorProvider'
import AdminNavigation from '../../components/admin/AdminNavigation'
import {
  MAX_PRODUCT_IMAGE_BYTES,
  MAX_PRODUCT_IMAGES,
  removeAllProductImages,
  removeUnreferencedProductImagePaths,
  uploadProductImage,
} from '../../lib/adminProductImages'
import {
  ensureNewProductImageIds,
  findOrphanPhotos,
  getDistinctProductColors,
  getRemovedProductImageIds,
  groupPhotosByColor,
  normalizePhotoColor,
  prepareProductImageRows,
  renumberPhotoPositions,
} from '../../lib/adminProductPhotoUtils'
import {
  createSkuSuggestion,
  formatCentsForInput,
  generateSlug,
  parseDollarsToCents,
  parseTags,
} from '../../lib/adminProductFormUtils'

const makeRowKey = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`

const createEmptyVariant = () => ({
  key: makeRowKey(),
  id: null,
  size: '',
  color: '',
  sku: '',
  stock_quantity: '0',
  low_stock_threshold: '5',
  price_override: '',
})

const createEmptyForm = () => ({
  name: '',
  slug: '',
  category_id: '',
  short_description: '',
  description: '',
  details: '',
  tags: '',
  base_price: '0.00',
  compare_at_price: '',
  is_active: false,
  variants: [createEmptyVariant()],
})

const serializeProductFields = (form) => {
  const productFields = { ...form }
  delete productFields.variants
  return JSON.stringify(productFields)
}
const serializeVariants = (variants) => JSON.stringify(variants)
const serializeCollectionIds = (ids) => JSON.stringify([...ids].sort())
const serializePhotos = (photos) => JSON.stringify(photos.map((photo) => (
  photo.kind === 'existing'
    ? {
      key: photo.key,
      kind: photo.kind,
      id: photo.id,
      url: photo.url,
      storagePath: photo.storagePath,
      color: photo.color,
      altText: photo.altText,
    }
    : {
      key: photo.key,
      kind: photo.kind,
      name: photo.file.name,
      size: photo.file.size,
      lastModified: photo.file.lastModified,
      color: photo.color,
      altText: photo.altText,
    }
)))

const existingPhoto = (image) => ({
  key: image.id,
  id: image.id,
  kind: 'existing',
  url: image.url,
  storagePath: image.storage_path,
  color: image.color ?? null,
  altText: image.alt_text ?? '',
  position: image.position,
  previewUrl: image.url,
})

const detailsToText = (details) => {
  if (typeof details === 'string') return details
  if (details == null) return ''
  return JSON.stringify(details, null, 2)
}

const variantFromDatabase = (variant) => ({
  key: variant.id,
  id: variant.id,
  size: variant.size ?? '',
  color: variant.color ?? '',
  sku: variant.sku ?? '',
  stock_quantity: String(variant.stock_quantity ?? 0),
  low_stock_threshold: String(variant.low_stock_threshold ?? 5),
  price_override: formatCentsForInput(variant.price_override_cents),
})

const createSavePayload = (form, includeFeaturedDefaults) => {
  const product = {
    category_id: form.category_id || null,
    name: form.name.trim(),
    slug: form.slug,
    short_description: form.short_description.trim(),
    description: form.description,
    details: form.details,
    tags: parseTags(form.tags),
    base_price_cents: parseDollarsToCents(form.base_price),
    compare_at_price_cents: form.compare_at_price.trim()
      ? parseDollarsToCents(form.compare_at_price)
      : null,
    is_active: form.is_active,
  }

  if (includeFeaturedDefaults) {
    product.is_featured = false
    product.featured_order = null
  }

  return product
}

const createVariantPayload = (variant) => ({
  id: variant.id,
  size: variant.size.trim() || null,
  color: variant.color.trim() || null,
  sku: variant.sku.trim(),
  stock_quantity: Number(variant.stock_quantity),
  low_stock_threshold: Number(variant.low_stock_threshold),
  price_override_cents: variant.price_override.trim()
    ? parseDollarsToCents(variant.price_override)
    : null,
})

const normalizeForComparison = (value) => String(value ?? '').trim().toLowerCase()

const logDatabaseError = (error) => {
  console.error(describeError(error).details)
}

class SaveStepError extends Error {
  constructor(step, originalError, rollbackError = null) {
    super('Admin save step failed.')
    this.step = step
    this.originalError = originalError
    this.rollbackError = rollbackError
  }
}

class ImageUploadFailure extends Error {
  constructor(originalError, uploadedPaths) {
    super('Product image upload failed.')
    this.originalError = originalError
    this.uploadedPaths = uploadedPaths
  }
}

function AdminProductForm({ mode, productId }) {
  const isEdit = mode === 'edit'
  const navigate = useNavigate()
  const { showError, showSuccess, handleExpiredSession } = useAdminErrors()
  const [form, setForm] = useState(createEmptyForm)
  const [photos, setPhotos] = useState([])
  const [categories, setCategories] = useState([])
  const [availableCollections, setAvailableCollections] = useState([])
  const [selectedCollectionIds, setSelectedCollectionIds] = useState([])
  const [collectionBaseline, setCollectionBaseline] = useState('[]')
  const [originalVariants, setOriginalVariants] = useState([])
  const [originalPhotoRows, setOriginalPhotoRows] = useState([])
  const [productBaseline, setProductBaseline] = useState(() => serializeProductFields(form))
  const [variantBaseline, setVariantBaseline] = useState(() => serializeVariants(form.variants))
  const [photoBaseline, setPhotoBaseline] = useState(() => serializePhotos([]))
  const [slugEdited, setSlugEdited] = useState(isEdit)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [loadErrorDismissed, setLoadErrorDismissed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [savedProductName, setSavedProductName] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [photoError, setPhotoError] = useState(null)
  const [photoDeletionConfirmationOpen, setPhotoDeletionConfirmationOpen] = useState(false)
  const [uploadProgress, setUploadProgress] = useState('')
  const [photoFilter, setPhotoFilter] = useState('')
  const [batchPhotoColor, setBatchPhotoColor] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryError, setCategoryError] = useState(null)
  const [addingCategory, setAddingCategory] = useState(false)
  const [sizesInput, setSizesInput] = useState('')
  const [colorsInput, setColorsInput] = useState('')
  const [variantHelperMessage, setVariantHelperMessage] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const objectUrlsRef = useRef(new Set())
  const fileInputRef = useRef(null)
  const createdProductIdRef = useRef(null)
  const createdProductVariantsSavedRef = useRef(false)
  const saveInProgressRef = useRef(false)

  useEffect(() => () => {
    objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
    objectUrlsRef.current.clear()
  }, [])

  useEffect(() => {
    let active = true

    const loadFormData = async () => {
      setLoading(true)
      setLoadError(null)
      setLoadErrorDismissed(false)
      setNotFound(false)

      try {
        const categoryRequest = fetchProductEditorCategories()
        const collectionsRequest = fetchCollectionEditorData()
        const productRequest = isEdit ? fetchProductForEditing(productId) : Promise.resolve(null)
        const membershipsRequest = isEdit ? fetchProductCollectionIds(productId) : Promise.resolve([])
        const [loadedCategories, catalogData, product, productCollectionIds, productImages] = await Promise.all([
          categoryRequest,
          collectionsRequest,
          productRequest,
          membershipsRequest,
          isEdit ? fetchProductImages(productId) : Promise.resolve([]),
        ])

        if (!active) return
        setCategories(loadedCategories)
        setAvailableCollections(catalogData.collections)
        setSelectedCollectionIds(productCollectionIds)
        setCollectionBaseline(serializeCollectionIds(productCollectionIds))
        setPhotoFilter('')
        setBatchPhotoColor('')

        if (isEdit && !product) {
          setNotFound(true)
          return
        }

        if (product) {
          const variants = (product.product_variants ?? []).map(variantFromDatabase)
          const nextForm = {
            name: product.name ?? '',
            slug: product.slug ?? '',
            category_id: product.category_id ?? '',
            short_description: product.short_description ?? '',
            description: product.description ?? '',
            details: detailsToText(product.details),
            tags: Array.isArray(product.tags) ? product.tags.join(', ') : '',
            base_price: formatCentsForInput(product.base_price_cents),
            compare_at_price: formatCentsForInput(product.compare_at_price_cents),
            is_active: Boolean(product.is_active),
            variants: variants.length ? variants : [createEmptyVariant()],
          }
          const original = (product.product_variants ?? []).map((variant) => ({
            ...variant,
            size: variant.size ?? null,
            color: variant.color ?? null,
            price_override_cents: variant.price_override_cents ?? null,
          }))
          const nextPhotos = productImages.map(existingPhoto)

          setForm(nextForm)
          setPhotos(nextPhotos)
          setOriginalVariants(original)
          setOriginalPhotoRows(productImages)
          setProductBaseline(serializeProductFields(nextForm))
          setVariantBaseline(serializeVariants(nextForm.variants))
          setPhotoBaseline(serializePhotos(nextPhotos))
          setSavedProductName(product.name ?? '')
          setSlugEdited(true)
        } else {
          const nextForm = createEmptyForm()
          setForm(nextForm)
          setPhotos([])
          setOriginalVariants([])
          setOriginalPhotoRows([])
          setProductBaseline(serializeProductFields(nextForm))
          setVariantBaseline(serializeVariants(nextForm.variants))
          setPhotoBaseline(serializePhotos([]))
          setSavedProductName('')
        }
      } catch (error) {
        if (active) {
          const description = describeError(error, 'Loading product editor')
          setLoadError(description)
          if (isExpiredSessionError(error)) handleExpiredSession(description)
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadFormData()
    return () => {
      active = false
    }
  }, [handleExpiredSession, isEdit, productId, loadAttempt])

  const isDirty = !loading
    && !loadError
    && !saving
    && !notFound
    && (
      serializeProductFields(form) !== productBaseline
      || serializeVariants(form.variants) !== variantBaseline
      || serializeCollectionIds(selectedCollectionIds) !== collectionBaseline
      || serializePhotos(photos) !== photoBaseline
    )
  const blocker = useBlocker(isDirty)
  const basePriceCents = parseDollarsToCents(form.base_price)
  const productColors = getDistinctProductColors(form.variants)
  const orphanPhotos = findOrphanPhotos(photos, form.variants)
  const photoGroups = groupPhotosByColor(photos)
  const photoFilters = [...productColors.map((color) => ({
    key: normalizePhotoColor(color),
    color,
  }))]
  for (const photo of photos) {
    const color = String(photo.color ?? '').trim()
    const key = normalizePhotoColor(color)
    if (key && !photoFilters.some((filter) => filter.key === key)) {
      photoFilters.push({ key, color })
    }
  }
  const effectiveBatchPhotoColor = productColors.find((color) =>
    normalizePhotoColor(color) === normalizePhotoColor(batchPhotoColor),
  ) ?? ''

  useEffect(() => {
    if (!isDirty) return undefined

    const warnBeforeUnload = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warnBeforeUnload)
    return () => window.removeEventListener('beforeunload', warnBeforeUnload)
  }, [isDirty])

  const focusField = (fieldName) => {
    const field = document.querySelector(`[data-field-key="${fieldName}"]`)
      ?? (fieldName === 'variants'
        ? document.querySelector('[data-field-key^="variant."][data-variant-first="true"]')
        : null)
    field?.focus()
  }

  const addPhotoFiles = (files) => {
    const additions = []
    const rejected = []
    let remainingSlots = MAX_PRODUCT_IMAGES - photos.length

    for (const file of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        rejected.push(`${file.name}: Only JPEG, PNG, and WebP images are allowed.`)
        continue
      }
      if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
        rejected.push(`${file.name}: The file exceeds the 5 MB limit.`)
        continue
      }
      if (remainingSlots <= 0) {
        rejected.push(`${file.name}: A product can have at most ${MAX_PRODUCT_IMAGES} photos.`)
        continue
      }

      const id = globalThis.crypto?.randomUUID?.()
      if (!id) {
        rejected.push(`${file.name}: A secure browser context is required to add product photos.`)
        continue
      }

      try {
        const previewUrl = URL.createObjectURL(file)
        objectUrlsRef.current.add(previewUrl)
        additions.push({
          key: makeRowKey(),
          id,
          kind: 'new',
          file,
          color: effectiveBatchPhotoColor || null,
          altText: '',
          previewUrl,
        })
        remainingSlots -= 1
      } catch {
        rejected.push(`${file.name}: A preview could not be created.`)
      }
    }

    if (additions.length > 0) {
      setPhotos((current) => [...current, ...additions])
    }
    setPhotoError(rejected.length > 0
      ? describeError(new Error(rejected.join('\n')), 'Adding photos failed')
      : null)
  }

  const handlePhotoPickerChange = (event) => {
    addPhotoFiles(Array.from(event.currentTarget.files ?? []))
    event.currentTarget.value = ''
  }

  const removePhoto = (key) => {
    const photo = photos.find((item) => item.key === key)
    if (photo?.kind === 'new') {
      if (objectUrlsRef.current.delete(photo.previewUrl)) {
        URL.revokeObjectURL(photo.previewUrl)
      }
    }
    setPhotos((current) => current.filter((item) => item.key !== key))
    if (photoFilter && normalizePhotoColor(photo?.color) === photoFilter) setPhotoFilter('')
  }

  const movePhoto = (index, destination) => {
    if (destination < 0 || destination >= photos.length) return
    setPhotos((current) => {
      const next = [...current]
      const [photo] = next.splice(index, 1)
      next.splice(destination, 0, photo)
      return next
    })
  }

  const makePhotoMain = (index) => {
    if (index === 0) return
    setPhotos((current) => {
      const next = [...current]
      const [photo] = next.splice(index, 1)
      next.unshift(photo)
      return next
    })
  }

  const updatePhoto = (key, fields) => {
    const photo = photos.find((item) => item.key === key)
    setPhotos((current) => current.map((photo) => (
      photo.key === key ? { ...photo, ...fields } : photo
    )))
    if (photoFilter && fields.color !== undefined
      && normalizePhotoColor(photo?.color) === photoFilter) {
      setPhotoFilter('')
    }
    setPhotoError(null)
  }

  const updateField = (fieldName, value) => {
    setFieldErrors({})
    setForm((current) => {
      const next = { ...current, [fieldName]: value }
      if (fieldName === 'name' && !slugEdited && !isEdit) {
        next.slug = generateSlug(value)
      }
      return next
    })
  }

  const updateVariant = (key, fieldName, value) => {
    setFieldErrors({})
    setPhotoError(null)
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant) =>
        variant.key === key ? { ...variant, [fieldName]: value } : variant,
      ),
    }))
  }

  const addCategory = async () => {
    const name = categoryName.trim()
    if (!name) {
      setCategoryError({ message: 'Enter a category name.', details: '' })
      focusField('categoryName')
      return
    }

    const slug = generateSlug(name)
    if (!slug) {
      setCategoryError({
        message: 'Enter a category name that can be used to create a slug.',
        details: '',
      })
      focusField('categoryName')
      return
    }

    setAddingCategory(true)
    setCategoryError(null)

    try {
      const category = await insertProductCategory(name, slug)
      setCategories((current) => [...current, category].sort((a, b) => a.name.localeCompare(b.name)))
      updateField('category_id', category.id)
      setCategoryName('')
    } catch (error) {
      logDatabaseError(error)
      const description = describeError(error, 'Adding category')
      setCategoryError(description)
      if (isExpiredSessionError(error)) handleExpiredSession(description)
    } finally {
      setAddingCategory(false)
    }
  }

  const addVariant = () => {
    setForm((current) => ({ ...current, variants: [...current.variants, createEmptyVariant()] }))
    setVariantHelperMessage('')
  }

  const removeVariant = (key) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.length > 1
        ? current.variants.filter((variant) => variant.key !== key)
        : current.variants,
    }))
    setFieldErrors({})
  }

  const generateVariants = () => {
    const sizes = [...new Set(sizesInput.split(',').map((value) => value.trim()).filter(Boolean))]
    const colors = [...new Set(colorsInput.split(',').map((value) => value.trim()).filter(Boolean))]
    if (sizes.length === 0 && colors.length === 0) {
      setVariantHelperMessage('Enter at least one size or color.')
      focusField('sizesInput')
      return
    }

    const sizeOptions = sizes.length ? sizes : ['']
    const colorOptions = colors.length ? colors : ['']
    const existingCombinations = new Set(form.variants.map((variant) =>
      `${normalizeForComparison(variant.size)}\u0000${normalizeForComparison(variant.color)}`,
    ))
    const existingSkus = new Set(form.variants.map((variant) => normalizeForComparison(variant.sku)))
    const additions = []

    for (const size of sizeOptions) {
      for (const color of colorOptions) {
        const combination = `${normalizeForComparison(size)}\u0000${normalizeForComparison(color)}`
        if (existingCombinations.has(combination)) continue
        existingCombinations.add(combination)

        let sku = createSkuSuggestion(form.slug || 'PRODUCT', size, color)
        let suffix = 2
        while (existingSkus.has(normalizeForComparison(sku))) {
          sku = `${createSkuSuggestion(form.slug || 'PRODUCT', size, color)}-${suffix}`
          suffix += 1
        }
        existingSkus.add(normalizeForComparison(sku))

        additions.push({
          ...createEmptyVariant(),
          size,
          color,
          sku,
          stock_quantity: '0',
        })
      }
    }

    if (additions.length === 0) {
      setVariantHelperMessage('All of those size and color combinations already exist.')
      return
    }

    const isUntouchedStandardRow = form.variants.length === 1
      && !form.variants[0].id
      && !form.variants[0].size.trim()
      && !form.variants[0].color.trim()
      && !form.variants[0].sku.trim()
      && form.variants[0].stock_quantity === '0'
      && form.variants[0].low_stock_threshold === '5'
      && !form.variants[0].price_override.trim()
    const existingRows = isUntouchedStandardRow ? [] : form.variants
    setForm((current) => ({ ...current, variants: [...existingRows, ...additions] }))
    setVariantHelperMessage(`${additions.length} variant${additions.length === 1 ? '' : 's'} added.`)
    setFieldErrors({})
  }

  const validate = () => {
    const errors = {}
    const addError = (key, message) => {
      if (!errors[key]) errors[key] = message
    }

    if (!form.name.trim()) addError('name', 'Product name is required.')
    if (form.name.trim().length > 120) addError('name', 'Product name must be 120 characters or fewer.')
    if (!form.slug) addError('slug', 'Slug is required.')
    else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug)) {
      addError('slug', 'Use lowercase letters, numbers, and single hyphens only.')
    }
    if (form.short_description.length > 160) {
      addError('short_description', 'Short description must be 160 characters or fewer.')
    }

    const baseCents = parseDollarsToCents(form.base_price)
    if (baseCents == null) {
      addError('base_price', 'Enter a price from $0 to $100,000 with up to two decimals.')
    }

    let compareCents = null
    if (form.compare_at_price.trim()) {
      compareCents = parseDollarsToCents(form.compare_at_price)
      if (compareCents == null) {
        addError('compare_at_price', 'Enter a price from $0 to $100,000 with up to two decimals.')
      } else if (baseCents != null && compareCents <= baseCents) {
        addError('compare_at_price', 'Compare-at price must be greater than the base price.')
      }
    }

    if (form.variants.length === 0) addError('variants', 'Add at least one variant.')
    if (form.variants.length > 1 && form.variants.some((variant) =>
      !variant.size.trim() && !variant.color.trim(),
    )) {
      addError('variants', 'A standard variant cannot be combined with other variants.')
    }

    const combinations = new Map()
    const skus = new Map()
    form.variants.forEach((variant) => {
      const rowPrefix = `variant.${variant.key}.`
      if (!variant.sku.trim()) addError(`${rowPrefix}sku`, 'SKU is required.')

      const stock = variant.stock_quantity.trim()
      if (!/^\d+$/.test(stock) || Number(stock) > 100000) {
        addError(`${rowPrefix}stock_quantity`, 'Enter a whole number from 0 to 100,000.')
      }

      const threshold = variant.low_stock_threshold.trim()
      if (!/^\d+$/.test(threshold) || Number(threshold) > 100000) {
        addError(`${rowPrefix}low_stock_threshold`, 'Enter a whole number from 0 to 100,000.')
      }

      if (variant.price_override.trim() && parseDollarsToCents(variant.price_override) == null) {
        addError(`${rowPrefix}price_override`, 'Enter a price from $0 to $100,000 with up to two decimals.')
      }

      const combination = `${normalizeForComparison(variant.size)}\u0000${normalizeForComparison(variant.color)}`
      if (combinations.has(combination)) {
        addError(`${rowPrefix}size`, 'This size and color combination is duplicated.')
        addError(`${rowPrefix}color`, 'This size and color combination is duplicated.')
      } else {
        combinations.set(combination, variant.key)
      }

      const skuKey = normalizeForComparison(variant.sku)
      if (skuKey && skus.has(skuKey)) {
        addError(`${rowPrefix}sku`, 'This SKU is duplicated.')
        addError(`variant.${skus.get(skuKey)}.sku`, 'This SKU is duplicated.')
      } else if (skuKey) {
        skus.set(skuKey, variant.key)
      }
    })

    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) {
      const firstInvalid = Object.keys(errors)[0]
      window.setTimeout(() => focusField(firstInvalid), 0)
      return null
    }

    return {
      product: createSavePayload(form, !isEdit),
      variants: form.variants.map(createVariantPayload),
      baseCents,
      compareCents,
    }
  }

  const saveWithStep = async (step, operation) => {
    try {
      return await operation()
    } catch (error) {
      logDatabaseError(error)
      throw new SaveStepError(step, error)
    }
  }

  const uploadNewPhotos = async (targetProductId, sourcePhotos) => {
    const newPhotos = sourcePhotos.filter((photo) => photo.kind === 'new')
    const uploaded = new Map()
    const paths = []
    const photosToUpload = []

    for (const photo of newPhotos) {
      if (photo.url && photo.storagePath) {
        uploaded.set(photo.key, { path: photo.storagePath, url: photo.url })
      } else {
        photosToUpload.push(photo)
      }
    }

    for (let index = 0; index < photosToUpload.length; index += 1) {
      const photo = photosToUpload[index]
      setUploadProgress(`Uploading ${index + 1} of ${photosToUpload.length}…`)

      try {
        const result = await uploadProductImage(targetProductId, photo.file)
        paths.push(result.path)
        uploaded.set(photo.key, result)
      } catch (error) {
        throw new ImageUploadFailure(error, paths)
      }
    }

    return {
      paths,
      photos: sourcePhotos.map((photo) => {
        if (photo.kind !== 'new') return photo
        const result = uploaded.get(photo.key)
        return {
          ...photo,
          url: result.url,
          storagePath: result.path,
        }
      }),
    }
  }

  const handleSave = async (event, confirmEmptyPhotoRemoval = false) => {
    event?.preventDefault()
    if (saveInProgressRef.current) return
    setFormError(null)
    setPhotoError(null)
    if (orphanPhotos.length > 0) {
      return
    }

    const validated = validate()
    if (!validated) return

    if (!isEdit && !globalThis.crypto?.randomUUID) {
      setFormError(describeError(
        new Error('A secure browser context is required to create products.'),
        'Saving product',
      ))
      return
    }

    setPhotoDeletionConfirmationOpen(false)
    saveInProgressRef.current = true
    setSaving(true)
    setUploadProgress('')
    let uploadedPaths = []
    let photoDetailsSaved = false
    let uploadedCleanupError = null
    let photoCleanupWarning = null
    let targetProductId = isEdit ? productId : createdProductIdRef.current
    let databasePhotoRows = originalPhotoRows

    try {
      if (!isEdit && !targetProductId) targetProductId = globalThis.crypto.randomUUID()
      if (photos.length === 0) {
        setUploadProgress('Checking saved photos…')
        databasePhotoRows = await saveWithStep(
          'photo check',
          () => fetchProductImages(targetProductId),
        )
        setOriginalPhotoRows(databasePhotoRows)
        if (!confirmEmptyPhotoRemoval && databasePhotoRows.length > 0) {
          setPhotoDeletionConfirmationOpen(true)
          return
        }
      }

      let uploadResult
      try {
        const photosWithIds = ensureNewProductImageIds(photos)
        setPhotos(photosWithIds)
        uploadResult = await uploadNewPhotos(targetProductId, photosWithIds)
      } catch (error) {
        const originalError = error instanceof ImageUploadFailure
          ? error.originalError
          : error
        const pathsToRemove = error instanceof ImageUploadFailure
          ? error.uploadedPaths
          : []
        let cleanupError = null

        if (pathsToRemove.length > 0) {
          try {
            await removeUnreferencedProductImagePaths(targetProductId, pathsToRemove)
          } catch (removeError) {
            logDatabaseError(removeError)
            cleanupError = removeError
          }
        }

        const description = describeError(originalError, 'Uploading photos failed')
        if (cleanupError) {
          const cleanupDescription = describeError(cleanupError, 'Cleanup failed')
          description.message = `${description.message} ${cleanupDescription.message}`
          description.details = `${description.details} · ${cleanupDescription.details}`
        }
        setFormError(description)
        if (isExpiredSessionError(originalError)) handleExpiredSession(description)
        return
      }

      uploadedPaths = Array.isArray(uploadResult?.paths) ? uploadResult.paths : []
      setPhotos(uploadResult.photos)
      const productPayload = validated.product
      setUploadProgress('Saving product…')

      if (!isEdit) {
        const newProductId = targetProductId
        if (createdProductIdRef.current) {
          await saveWithStep('product', () => updateProduct(newProductId, productPayload))
        } else {
          await saveWithStep('product', () => insertProduct({
            id: newProductId,
            ...productPayload,
          }))
          createdProductIdRef.current = newProductId
        }

        if (!createdProductVariantsSavedRef.current) {
          setUploadProgress('Saving variants…')
          try {
            await insertProductVariants(newProductId, validated.variants)
            createdProductVariantsSavedRef.current = true
          } catch (error) {
            logDatabaseError(error)
            let rollbackError = null
            try {
              await deleteProduct(newProductId)
              createdProductIdRef.current = null
            } catch (cleanupError) {
              logDatabaseError(cleanupError)
              rollbackError = cleanupError
            }
            throw new SaveStepError('variants', error, rollbackError)
          }
        }
      } else {
        await saveWithStep('product', () => updateProduct(productId, productPayload))
      }

      setUploadProgress('Saving photo details…')
      const orderedPhotos = renumberPhotoPositions(uploadResult.photos).map((photo) => {
        if (productColors.length < 2 || !photo.color) return photo
        const matchingColor = productColors.find((color) =>
          normalizePhotoColor(color) === normalizePhotoColor(photo.color),
        )
        return matchingColor ? { ...photo, color: matchingColor } : photo
      })
      const {
        photos: photosForSave,
        newRows: newPhotoRows,
        existingRows: existingPhotoRows,
      } = prepareProductImageRows(
        targetProductId,
        orderedPhotos,
      )
      setPhotos(photosForSave)
      await saveWithStep(
        'photo details',
        () => saveProductImages(targetProductId, newPhotoRows, existingPhotoRows),
      )
      const removedPhotoIds = getRemovedProductImageIds(databasePhotoRows, photosForSave)
      const deletedRows = await saveWithStep(
        'removed photo rows',
        () => deleteProductImages(targetProductId, removedPhotoIds),
      )
      photoDetailsSaved = true
      const removedStoragePaths = (Array.isArray(deletedRows) ? deletedRows : [])
        .map((row) => row.storage_path)
        .filter(Boolean)
      if (removedStoragePaths.length > 0) {
        setUploadProgress('Cleaning up removed photos…')
        try {
          await removeUnreferencedProductImagePaths(
            targetProductId,
            removedStoragePaths,
          )
        } catch (error) {
          logDatabaseError(error)
          photoCleanupWarning = describeError(error, 'Removing old photos')
          if (isExpiredSessionError(error)) handleExpiredSession(photoCleanupWarning)
        }
      }

      const refreshedPhotoRows = await saveWithStep(
        'photo refresh',
        () => fetchProductImages(targetProductId),
      )
      const savedPhotos = (Array.isArray(refreshedPhotoRows) ? refreshedPhotoRows : [])
        .map(existingPhoto)
      photosForSave
        .filter((photo) => photo.kind === 'new')
        .forEach((photo) => {
          if (objectUrlsRef.current.delete(photo.previewUrl)) {
            URL.revokeObjectURL(photo.previewUrl)
          }
        })
      setPhotos(savedPhotos)
      setOriginalPhotoRows(Array.isArray(refreshedPhotoRows) ? refreshedPhotoRows : [])
      setPhotoBaseline(serializePhotos(savedPhotos))
      setProductBaseline(serializeProductFields(form))
      if (!isEdit) {
        setVariantBaseline(serializeVariants(form.variants))
      } else {
        setUploadProgress('Saving variants…')
        await saveWithStep(
          'variants',
          () => syncProductVariants(productId, validated.variants, originalVariants),
        )
        setVariantBaseline(serializeVariants(form.variants))
      }

      setUploadProgress('Saving collections…')
      await saveWithStep(
        'collections',
        () => saveProductCollectionMemberships(targetProductId, selectedCollectionIds),
      )
      setCollectionBaseline(serializeCollectionIds(selectedCollectionIds))

      navigate('/admin', {
        replace: true,
        state: { message: 'Product saved.', warning: photoCleanupWarning },
      })
    } catch (error) {
      if (!photoDetailsSaved && uploadedPaths.length > 0) {
        try {
          const removedPaths = await removeUnreferencedProductImagePaths(targetProductId, uploadedPaths)
          if (removedPaths.length > 0) {
            const removedPathSet = new Set(removedPaths)
            setPhotos((current) => current.map((photo) => (
              removedPathSet.has(photo.storagePath)
                ? { ...photo, url: undefined, storagePath: undefined }
                : photo
            )))
          }
        } catch (cleanupError) {
          logDatabaseError(cleanupError)
          uploadedCleanupError = cleanupError
        }
      }

      if (error instanceof SaveStepError) {
        const context = error.step === 'photo details'
          ? 'Saving photo details failed'
          : error.step === 'photo check'
            ? 'Checking saved photos failed'
          : `Saving product ${error.step}`
        const description = describeError(
          error.originalError,
          context,
        )
        if (!isEdit && error.step === 'collections' && createdProductIdRef.current) {
          description.message = `The product was saved, but saving its collections failed; some changes may already have been applied. ${description.message} Retry to finish saving.`
        }
        if (error.rollbackError) {
          const rollbackDescription = describeError(error.rollbackError, 'Product rollback failed')
          description.message = `${description.message} ${rollbackDescription.message}`
          description.details = `${description.details} · ${rollbackDescription.details}`
        }
        if (uploadedCleanupError) {
          const cleanupDescription = describeError(uploadedCleanupError, 'Uploaded photo cleanup failed')
          description.message = `${description.message} ${cleanupDescription.message}`
          description.details = `${description.details} · ${cleanupDescription.details}`
        }
        if (photoCleanupWarning) {
          description.message += ` ${photoCleanupWarning.message}`
          description.details = `${description.details} · ${photoCleanupWarning.details}`
        }
        setFormError(description)
        if (isExpiredSessionError(error.originalError)) handleExpiredSession(description)
      } else {
        logDatabaseError(error)
        const description = describeError(error, 'Saving product')
        setFormError(description)
        if (isExpiredSessionError(error)) handleExpiredSession(description)
      }
    } finally {
      saveInProgressRef.current = false
      setSaving(false)
      setUploadProgress('')
    }
  }

  const addFieldError = (name, message) => fieldErrors[name] && (
    <p id={`${name}-error`} role="alert" className="mt-1 text-sm text-charcoal">
      {message}
    </p>
  )

  const handleDelete = async () => {
    setSaving(true)
    setUploadProgress('Removing product photos…')
    let photoWarning = null

    try {
      try {
        await removeAllProductImages(productId)
      } catch (error) {
        logDatabaseError(error)
        photoWarning = describeError(error, 'Removing product photos')
        if (isExpiredSessionError(error)) handleExpiredSession(photoWarning)
      }

      await deleteProduct(productId)
      showSuccess('Product deleted.')
      navigate('/admin', {
        replace: true,
        state: { warning: photoWarning },
      })
    } catch (error) {
      logDatabaseError(error)
      showError(error, 'Deleting product', photoWarning?.message ?? '')
      if (isExpiredSessionError(error)) handleExpiredSession(describeError(error, 'Deleting product'))
    } finally {
      setSaving(false)
      setUploadProgress('')
    }
  }

  const blockerActive = blocker.state === 'blocked'
  const submitLabel = saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create product'
  const pageTitle = isEdit ? 'Edit product' : 'Add product'
  const comparePriceCents = form.compare_at_price.trim()
    ? parseDollarsToCents(form.compare_at_price)
    : null

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bone px-4 text-charcoal">
        {isEdit ? 'Loading product…' : 'Loading categories…'}
      </main>
    )
  }

  if (loadError || notFound) {
    return (
      <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8">
        <section className="mx-auto max-w-3xl border border-charcoal/15 bg-white p-6 sm:p-10">
          <Link to="/admin" className="inline-flex min-h-11 items-center text-sm text-muted underline">
            Back to products
          </Link>
          {notFound ? (
            <h1 className="mt-6 text-2xl font-bold">Product not found</h1>
          ) : (
            <>
              {!loadErrorDismissed && (
                <ErrorNotice
                  error={loadError}
                  onDismiss={() => setLoadErrorDismissed(true)}
                  className="mt-6"
                />
              )}
              <button
                type="button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                className="mt-5 min-h-11 border border-charcoal/20 px-5 text-sm font-medium"
              >
                Try again
              </button>
            </>
          )}
        </section>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-bone px-4 py-8 text-charcoal sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-5xl">
        <Link to="/admin" className="inline-flex min-h-11 items-center text-sm text-muted underline underline-offset-4">
          Back to products
        </Link>
        <div className="mt-4">
          <AdminNavigation />
        </div>
        <div className="mb-7 mt-4 flex flex-col gap-3 border-b border-charcoal/15 pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-muted">Admin inventory</p>
            <h1 className="mt-2 text-3xl font-bold">{pageTitle}</h1>
          </div>
          {isEdit && (
            <button
              type="button"
              onClick={() => {
                setDeleteOpen(true)
                setDeleteConfirmation('')
              }}
              disabled={saving}
              className="min-h-11 w-full border border-charcoal/30 px-5 text-sm font-medium text-charcoal sm:w-auto"
            >
              Delete product
            </button>
          )}
        </div>

        {formError && (
          <ErrorNotice
            error={formError}
            onDismiss={() => setFormError(null)}
            className="mb-5"
          />
        )}
        {uploadProgress && (
          <p role="status" aria-live="polite" className="mb-5 border border-charcoal/15 bg-white p-4 text-sm">
            {uploadProgress}
          </p>
        )}

        <form onSubmit={handleSave} noValidate>
          <fieldset disabled={saving} className="space-y-6">
          <section className="space-y-5 border border-charcoal/15 bg-white p-4 sm:p-6">
            <h2 className="text-xl font-semibold">Details</h2>
            <div>
              <label htmlFor="product-name" className="mb-2 block text-sm font-medium">Name *</label>
              <input
                id="product-name"
                data-field-key="name"
                required
                maxLength={120}
                value={form.name}
                onChange={(event) => updateField('name', event.target.value)}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? 'name-error' : undefined}
                className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none"
              />
              {addFieldError('name', fieldErrors.name)}
              <p className="mt-1 text-xs text-muted">{form.name.length}/120</p>
            </div>

            <div>
              <label htmlFor="product-slug" className="mb-2 block text-sm font-medium">Slug *</label>
              <input
                id="product-slug"
                data-field-key="slug"
                required
                value={form.slug}
                onChange={(event) => {
                  setSlugEdited(true)
                  updateField('slug', event.target.value)
                }}
                aria-invalid={Boolean(fieldErrors.slug)}
                aria-describedby={fieldErrors.slug ? 'slug-error' : undefined}
                autoComplete="off"
                className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none"
              />
              {addFieldError('slug', fieldErrors.slug)}
            </div>

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <div>
                <label htmlFor="product-category" className="mb-2 block text-sm font-medium">Category</label>
                <select
                  id="product-category"
                  value={form.category_id}
                  onChange={(event) => updateField('category_id', event.target.value)}
                  className="h-11 w-full border border-charcoal/20 bg-white px-3 text-base focus:border-charcoal focus:outline-none"
                >
                  <option value="">No category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>{category.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  data-field-key="categoryName"
                  aria-label="New category name"
                  value={categoryName}
                  onChange={(event) => {
                    setCategoryName(event.target.value)
                    setCategoryError(null)
                  }}
                  placeholder="New category"
                  className="h-11 min-w-0 flex-1 border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none sm:w-48"
                />
                <button
                  type="button"
                  onClick={addCategory}
                  disabled={addingCategory}
                  className="min-h-11 shrink-0 border border-charcoal/20 px-3 text-sm font-medium disabled:opacity-50"
                >
                  {addingCategory ? 'Adding…' : 'Add category'}
                </button>
              </div>
            </div>
            {categoryError && (
              <ErrorNotice
                error={categoryError}
                onDismiss={() => setCategoryError(null)}
              />
            )}

            <div>
              <label htmlFor="product-short-description" className="mb-2 block text-sm font-medium">Short description</label>
              <input
                id="product-short-description"
                data-field-key="short_description"
                maxLength={160}
                value={form.short_description}
                onChange={(event) => updateField('short_description', event.target.value)}
                aria-invalid={Boolean(fieldErrors.short_description)}
                aria-describedby={fieldErrors.short_description ? 'short_description-error' : undefined}
                className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none"
              />
              {addFieldError('short_description', fieldErrors.short_description)}
              <p className="mt-1 text-xs text-muted">{form.short_description.length}/160</p>
            </div>

            <div>
              <label htmlFor="product-description" className="mb-2 block text-sm font-medium">Description</label>
              <textarea
                id="product-description"
                value={form.description}
                onChange={(event) => updateField('description', event.target.value)}
                rows="4"
                className="w-full border border-charcoal/20 px-3 py-2 text-base focus:border-charcoal focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="product-details" className="mb-2 block text-sm font-medium">Fit, materials and care</label>
              <textarea
                id="product-details"
                value={form.details}
                onChange={(event) => updateField('details', event.target.value)}
                rows="4"
                className="w-full border border-charcoal/20 px-3 py-2 text-base focus:border-charcoal focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="product-tags" className="mb-2 block text-sm font-medium">Tags</label>
              <input
                id="product-tags"
                value={form.tags}
                onChange={(event) => updateField('tags', event.target.value)}
                placeholder="streetwear, essentials"
                className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none"
              />
              <p className="mt-1 text-xs text-muted">Comma-separated; tags are trimmed and stored lowercase.</p>
            </div>
          </section>

          <section className="space-y-4 border border-charcoal/15 bg-white p-4 sm:p-6">
            <div>
              <h2 className="text-xl font-semibold">Collections</h2>
              <p className="mt-1 text-sm text-muted">Choose every collection this product belongs to.</p>
            </div>
            {availableCollections.length === 0 ? (
              <p className="py-2 text-sm text-muted">No collections available.</p>
            ) : (
              <ul className="divide-y divide-charcoal/10 border-y border-charcoal/10">
                {availableCollections.map((collection) => (
                  <li key={collection.id}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selectedCollectionIds.includes(collection.id)}
                        onChange={(event) => {
                          setFormError(null)
                          setSelectedCollectionIds((current) => event.target.checked
                            ? [...current, collection.id]
                            : current.filter((collectionId) => collectionId !== collection.id))
                        }}
                        className="h-5 w-5 shrink-0 accent-charcoal"
                      />
                      <span className="min-w-0 break-words">{collection.name}</span>
                      {!collection.is_active && <span className="shrink-0 border border-charcoal/15 px-2 py-1 text-[10px] uppercase tracking-[0.1em]">Inactive</span>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-5 border border-charcoal/15 bg-white p-4 sm:p-6">
            <div>
              <h2 className="text-xl font-semibold">Photos</h2>
              <p className="mt-1 text-sm text-muted">JPEG, PNG, or WebP; up to 5 MB each and 8 photos total.</p>
            </div>

            {productColors.length >= 2 && (
              <div className="max-w-sm">
                <label htmlFor="batch-photo-color" className="mb-2 block text-sm font-medium">Add as</label>
                <select
                  id="batch-photo-color"
                  value={effectiveBatchPhotoColor}
                  onChange={(event) => setBatchPhotoColor(event.target.value)}
                  className="h-11 w-full border border-charcoal/20 bg-white px-3 text-base"
                >
                  <option value="">All colors</option>
                  {productColors.map((color) => (
                    <option key={normalizePhotoColor(color)} value={color}>{color}</option>
                  ))}
                </select>
              </div>
            )}

            <div
              onDragOver={(event) => {
                event.preventDefault()
                setIsDragging(true)
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setIsDragging(false)
              }}
              onDrop={(event) => {
                event.preventDefault()
                setIsDragging(false)
                addPhotoFiles(Array.from(event.dataTransfer.files ?? []))
              }}
              className={`flex min-h-36 flex-col items-center justify-center gap-3 border border-dashed px-4 py-6 text-center ${
                isDragging ? 'border-charcoal bg-bone' : 'border-charcoal/30'
              }`}
            >
              <p className="text-sm text-muted">Drop photos here, or choose files from your device.</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                multiple
                aria-label="Choose product photos"
                onChange={handlePhotoPickerChange}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-11 border border-charcoal/20 px-5 text-sm font-medium"
              >
                Choose photos
              </button>
            </div>

            {photoError && (
              <ErrorNotice
                error={photoError}
                onDismiss={() => setPhotoError(null)}
              />
            )}

            {orphanPhotos.length > 0 && (
              <div className="space-y-3">
                <ErrorNotice error={describeError(
                  new Error('Some photos are tagged with colors that are no longer in the variants.'),
                  'Saving photos failed',
                )} />
                <ul className="list-inside list-disc space-y-1 text-sm text-charcoal">
                  {orphanPhotos.map((photo) => (
                    <li key={photo.key}>
                      {photo.file?.name || photo.altText || `Photo ${photos.indexOf(photo) + 1}`}
                      {' — '}
                      {String(photo.color).trim()}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => {
                    const orphanKeys = new Set(orphanPhotos.map((photo) => photo.key))
                    setPhotos((current) => current.map((photo) => (
                      orphanKeys.has(photo.key) ? { ...photo, color: null } : photo
                    )))
                    setPhotoError(null)
                  }}
                  className="min-h-11 w-full border border-charcoal/20 px-4 text-sm font-medium sm:w-auto"
                >
                  Move these to All colors
                </button>
              </div>
            )}

            {photos.length > 0 && (
              <>
                <div role="tablist" aria-label="Filter photos by color" className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={photoFilter === ''}
                    onClick={() => setPhotoFilter('')}
                    className={`min-h-11 border px-3 text-sm ${photoFilter === '' ? 'border-charcoal bg-charcoal text-bone' : 'border-charcoal/20'}`}
                  >
                    All photos ({photos.length})
                  </button>
                  {photoFilters.map(({ key, color }) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={photoFilter === key}
                      onClick={() => setPhotoFilter(key)}
                      className={`min-h-11 border px-3 text-sm ${photoFilter === key ? 'border-charcoal bg-charcoal text-bone' : 'border-charcoal/20'}`}
                    >
                      {color} ({photoGroups.get(key)?.length ?? 0})
                    </button>
                  ))}
                </div>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {photos.map((photo, index) => ({ photo, index }))
                  .filter(({ photo }) => (
                    photoFilter === '' || normalizePhotoColor(photo.color) === photoFilter
                  ))
                  .map(({ photo, index }) => (
                  <li key={photo.key} className="min-w-0 border border-charcoal/15 bg-white p-2">
                    <div className="relative">
                      <img
                        src={photo.previewUrl}
                        alt={photo.altText || `Product photo ${index + 1}`}
                        className="h-32 w-full bg-bone object-cover"
                      />
                      {index === 0 && (
                        <span className="absolute left-2 top-2 bg-charcoal px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-bone">
                          Main photo
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex min-h-5 items-center justify-between gap-2 text-[10px] text-muted">
                      <span className="truncate">{photo.kind === 'new' ? photo.file.name : 'Saved photo'}</span>
                      {photo.kind === 'new' && <span className="shrink-0">Not saved yet</span>}
                    </div>
                    <span className="mt-2 inline-flex max-w-full truncate border border-charcoal/10 bg-bone px-2 py-1 text-xs text-charcoal">
                      {photo.color?.trim() || 'All colors'}
                    </span>
                    {productColors.length >= 2 && (
                      <div className="mt-2">
                        <label htmlFor={`photo-color-${photo.key}`} className="mb-1 block text-xs font-medium">
                          Shows for
                        </label>
                        <select
                          id={`photo-color-${photo.key}`}
                          aria-label={`Shows for photo ${index + 1}`}
                          value={productColors.find((color) =>
                            normalizePhotoColor(color) === normalizePhotoColor(photo.color),
                          ) ?? (photo.color && orphanPhotos.some((orphan) => orphan.key === photo.key)
                            ? photo.color
                            : '')}
                          onChange={(event) => updatePhoto(photo.key, {
                            color: event.target.value || null,
                          })}
                          className="h-11 w-full border border-charcoal/20 bg-white px-2 text-sm"
                        >
                          <option value="">All colors</option>
                          {productColors.map((color) => (
                            <option key={normalizePhotoColor(color)} value={color}>{color}</option>
                          ))}
                          {photo.color && orphanPhotos.some((orphan) => orphan.key === photo.key) && (
                            <option value={photo.color}>{photo.color} (not in variants)</option>
                          )}
                        </select>
                      </div>
                    )}
                    <div className="mt-2">
                      <label htmlFor={`photo-alt-${photo.key}`} className="mb-1 block text-xs font-medium">
                        Alt text
                      </label>
                      <input
                        id={`photo-alt-${photo.key}`}
                        type="text"
                        maxLength={160}
                        value={photo.altText}
                        onChange={(event) => updatePhoto(photo.key, { altText: event.target.value })}
                        placeholder={`${form.name || 'Product name'} - ${photo.color?.trim() || 'All colors'}`}
                        className="h-11 w-full min-w-0 border border-charcoal/20 px-2 text-sm"
                      />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-label={`Move photo ${index + 1} earlier`}
                        onClick={() => movePhoto(index, index - 1)}
                        disabled={index === 0}
                        className="min-h-11 border border-charcoal/20 px-1 text-[11px] disabled:opacity-40"
                      >
                        Earlier
                      </button>
                      <button
                        type="button"
                        aria-label={`Move photo ${index + 1} later`}
                        onClick={() => movePhoto(index, index + 1)}
                        disabled={index === photos.length - 1}
                        className="min-h-11 border border-charcoal/20 px-1 text-[11px] disabled:opacity-40"
                      >
                        Later
                      </button>
                      <button
                        type="button"
                        aria-label={`Make photo ${index + 1} the main photo`}
                        onClick={() => makePhotoMain(index)}
                        disabled={index === 0}
                        className="min-h-11 border border-charcoal/20 px-1 text-[11px] disabled:opacity-40"
                      >
                        Make main
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove photo ${index + 1}`}
                        onClick={() => removePhoto(photo.key)}
                        className="min-h-11 border border-charcoal/20 px-1 text-[11px]"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              </>
            )}
          </section>

          <section className="space-y-5 border border-charcoal/15 bg-white p-4 sm:p-6">
            <h2 className="text-xl font-semibold">Pricing</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="product-base-price" className="mb-2 block text-sm font-medium">Base price ($) *</label>
                <input
                  id="product-base-price"
                  data-field-key="base_price"
                  type="number"
                  min="0"
                  max="100000"
                  step="0.01"
                  inputMode="decimal"
                  value={form.base_price}
                  onChange={(event) => updateField('base_price', event.target.value)}
                  aria-invalid={Boolean(fieldErrors.base_price)}
                  aria-describedby={fieldErrors.base_price ? 'base_price-error' : undefined}
                  className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none"
                />
                {addFieldError('base_price', fieldErrors.base_price)}
                {basePriceCents != null && (
                  <p className="mt-1 text-xs text-muted">Current base price: {formatPrice(basePriceCents)}</p>
                )}
              </div>
              <div>
                <label htmlFor="product-compare-price" className="mb-2 block text-sm font-medium">Compare-at price ($)</label>
                <input
                  id="product-compare-price"
                  data-field-key="compare_at_price"
                  type="number"
                  min="0"
                  max="100000"
                  step="0.01"
                  inputMode="decimal"
                  value={form.compare_at_price}
                  onChange={(event) => updateField('compare_at_price', event.target.value)}
                  aria-invalid={Boolean(fieldErrors.compare_at_price)}
                  aria-describedby={fieldErrors.compare_at_price ? 'compare_at_price-error' : undefined}
                  className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none"
                />
                {addFieldError('compare_at_price', fieldErrors.compare_at_price)}
                {comparePriceCents != null && (
                  <p className="mt-1 text-xs text-muted">Compare-at: {formatPrice(comparePriceCents)}</p>
                )}
              </div>
            </div>
          </section>

          <section className="space-y-3 border border-charcoal/15 bg-white p-4 sm:p-6">
            <h2 className="text-xl font-semibold">Status</h2>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <button
                type="button"
                role="switch"
                aria-checked={form.is_active}
                onClick={() => updateField('is_active', !form.is_active)}
                className={`min-h-11 w-full border px-4 text-sm font-medium sm:w-36 ${form.is_active ? 'border-charcoal bg-charcoal text-bone' : 'border-charcoal/20 bg-white text-charcoal'}`}
              >
                {form.is_active ? 'Active' : 'Draft'}
              </button>
              <p className="text-sm text-muted">Draft products are hidden from customers.</p>
            </div>
          </section>

          <section className="space-y-5 border border-charcoal/15 bg-white p-4 sm:p-6">
            <div>
              <h2 className="text-xl font-semibold">Variants</h2>
              <p className="mt-1 text-sm text-muted">Add at least one size/color variant, or use one standard row.</p>
            </div>

            <div className="grid gap-3 border border-charcoal/10 bg-bone p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end sm:p-4">
              <div>
                <label htmlFor="variant-sizes" className="mb-2 block text-sm font-medium">Sizes</label>
                <input
                  id="variant-sizes"
                  data-field-key="sizesInput"
                  value={sizesInput}
                  onChange={(event) => setSizesInput(event.target.value)}
                  placeholder="S, M, L, XL"
                  className="h-11 w-full border border-charcoal/20 bg-white px-3 text-base"
                />
              </div>
              <div>
                <label htmlFor="variant-colors" className="mb-2 block text-sm font-medium">Colors</label>
                <input
                  id="variant-colors"
                  value={colorsInput}
                  onChange={(event) => setColorsInput(event.target.value)}
                  placeholder="Black, Bone"
                  className="h-11 w-full border border-charcoal/20 bg-white px-3 text-base"
                />
              </div>
              <button
                type="button"
                onClick={generateVariants}
                className="min-h-11 border border-charcoal/20 bg-white px-4 text-sm font-medium"
              >
                Generate variants
              </button>
              {variantHelperMessage && <p role="status" className="text-sm sm:col-span-3">{variantHelperMessage}</p>}
            </div>

            {fieldErrors.variants && <p role="alert" className="text-sm">{fieldErrors.variants}</p>}

            <div className="space-y-4">
              {form.variants.map((variant, index) => {
                const rowErrors = (fieldName) => fieldErrors[`variant.${variant.key}.${fieldName}`]
                const fieldId = (fieldName) => `variant-${variant.key}-${fieldName}`

                return (
                  <article key={variant.key} className="space-y-4 border border-charcoal/15 p-3 sm:p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-medium">Variant {index + 1}</h3>
                      <button
                        type="button"
                        onClick={() => removeVariant(variant.key)}
                        disabled={form.variants.length <= 1}
                        className="min-h-11 border border-charcoal/20 px-3 text-sm disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {[
                        ['size', 'Size', 'e.g. M'],
                        ['color', 'Color', 'e.g. Black'],
                        ['sku', 'SKU', 'Unique SKU'],
                        ['stock_quantity', 'Stock quantity', '0'],
                        ['low_stock_threshold', 'Low-stock threshold', '5'],
                        ['price_override', 'Price override ($)', 'Optional'],
                      ].map(([fieldName, label, placeholder]) => {
                        const numeric = ['stock_quantity', 'low_stock_threshold', 'price_override'].includes(fieldName)
                        const refName = `variant.${variant.key}.${fieldName}`
                        return (
                          <div key={fieldName}>
                            <label htmlFor={fieldId(fieldName)} className="mb-2 block text-sm font-medium">{label}</label>
                            <input
                              id={fieldId(fieldName)}
                              data-field-key={refName}
                              data-variant-first={index === 0 && fieldName === 'size' ? 'true' : undefined}
                              type={numeric ? 'number' : 'text'}
                              min={fieldName === 'price_override' ? '0' : numeric ? '0' : undefined}
                              max={numeric ? '100000' : undefined}
                              step={fieldName === 'price_override' ? '0.01' : numeric ? '1' : undefined}
                              inputMode={numeric ? 'decimal' : undefined}
                              value={variant[fieldName]}
                              onChange={(event) => updateVariant(variant.key, fieldName, event.target.value)}
                              placeholder={placeholder}
                              aria-invalid={Boolean(rowErrors(fieldName))}
                              aria-describedby={rowErrors(fieldName) ? `${fieldId(fieldName)}-error` : undefined}
                              className="h-11 w-full border border-charcoal/20 px-3 text-base focus:border-charcoal focus:outline-none"
                            />
                            {rowErrors(fieldName) && (
                              <p id={`${fieldId(fieldName)}-error`} role="alert" className="mt-1 text-sm">
                                {rowErrors(fieldName)}
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </article>
                )
              })}
            </div>

            <button
              type="button"
              onClick={addVariant}
              className="min-h-11 w-full border border-charcoal/20 px-4 text-sm font-medium sm:w-auto"
            >
              Add row
            </button>
          </section>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Link
              to="/admin"
              className="inline-flex min-h-11 items-center justify-center border border-charcoal/20 px-5 text-sm font-medium"
            >
              Back to products
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="min-h-11 bg-charcoal px-6 text-sm font-medium uppercase tracking-[0.16em] text-bone disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitLabel}
            </button>
          </div>
          </fieldset>
        </form>

        {photoDeletionConfirmationOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-product-photos-title"
              className="w-full max-w-md border border-charcoal/15 bg-white p-5 sm:p-7"
            >
              <h2 id="delete-product-photos-title" className="text-xl font-bold">Delete all product photos?</h2>
              <p className="mt-3 text-sm text-muted">
                Saving with no photos will remove all saved photos from this product.
              </p>
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setPhotoDeletionConfirmationOpen(false)}
                  disabled={saving}
                  className="min-h-11 border border-charcoal/20 px-4 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(null, true)}
                  disabled={saving}
                  className="min-h-11 bg-charcoal px-4 text-sm font-medium text-bone disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Delete photos and save
                </button>
              </div>
            </section>
          </div>
        )}

        {deleteOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4 py-6">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="delete-product-title"
              className="w-full max-w-md border border-charcoal/15 bg-white p-5 sm:p-7"
            >
              <h2 id="delete-product-title" className="text-xl font-bold">Delete product?</h2>
              <p className="mt-3 text-sm text-muted">
                Type <strong className="text-charcoal">{savedProductName}</strong> to confirm. Its variants will also be deleted.
              </p>
              <label htmlFor="delete-confirmation" className="mt-5 block text-sm font-medium">
                Product name
              </label>
              <input
                id="delete-confirmation"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                className="mt-2 h-11 w-full border border-charcoal/20 px-3 text-base"
              />
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setDeleteOpen(false)}
                  disabled={saving}
                  className="min-h-11 border border-charcoal/20 px-4 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving || deleteConfirmation !== savedProductName}
                  className="min-h-11 bg-charcoal px-4 text-sm font-medium text-bone disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? 'Deleting…' : 'Delete product'}
                </button>
              </div>
            </section>
          </div>
        )}

        {blockerActive && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 px-4 py-6">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="unsaved-changes-title"
              className="w-full max-w-md border border-charcoal/15 bg-white p-5 sm:p-7"
            >
              <h2 id="unsaved-changes-title" className="text-xl font-bold">Unsaved changes</h2>
              <p className="mt-3 text-sm text-muted">Leave this page and discard your changes?</p>
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => blocker.reset()}
                  className="min-h-11 border border-charcoal/20 px-4 text-sm"
                >
                  Stay
                </button>
                <button
                  type="button"
                  onClick={() => blocker.proceed()}
                  className="min-h-11 bg-charcoal px-4 text-sm font-medium text-bone"
                >
                  Leave page
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  )
}

export default AdminProductForm
