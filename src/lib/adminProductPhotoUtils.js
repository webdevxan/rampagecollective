export const normalizePhotoColor = (color) =>
  String(color ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

export const getDistinctProductColors = (variants) => {
  const colors = new Map()
  for (const variant of variants) {
    const color = String(variant.color ?? '').trim()
    const key = normalizePhotoColor(color)
    if (key && !colors.has(key)) colors.set(key, color)
  }
  return [...colors.values()]
}

export const renumberPhotoPositions = (photos) => photos.map((photo, index) => ({
  ...photo,
  position: index + 1,
}))

const createProductImageId = () => {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('A secure browser context is required to save product photos.')
  }
  return globalThis.crypto.randomUUID()
}

export const ensureNewProductImageIds = (photos, createId = createProductImageId) =>
  photos.map((photo) => (
    photo.kind === 'new' && !photo.id
      ? { ...photo, id: createId() }
      : photo
  ))

export const validateProductImageRows = (rows) => {
  const positions = new Set()
  const ids = new Set()
  const requiredTextFields = ['id', 'product_id', 'url', 'storage_path']

  rows.forEach((row, index) => {
    const photoNumber = index + 1
    if (row == null || typeof row !== 'object') {
      throw new Error(`Photo ${photoNumber} is missing its id.`)
    }

    for (const field of requiredTextFields) {
      if (typeof row[field] !== 'string' || row[field].trim() === '') {
        throw new Error(`Photo ${photoNumber} is missing its ${field}.`)
      }
    }
    if (ids.has(row.id)) throw new Error(`Photo ${photoNumber} has a duplicate id.`)
    ids.add(row.id)

    if (!Object.hasOwn(row, 'color') || (row.color !== null && typeof row.color !== 'string')) {
      throw new Error(`Photo ${photoNumber} is missing its color.`)
    }
    if (!Object.hasOwn(row, 'alt_text') || (row.alt_text !== null && typeof row.alt_text !== 'string')) {
      throw new Error(`Photo ${photoNumber} is missing its alt_text.`)
    }
    if (!Object.hasOwn(row, 'position') || row.position == null) {
      throw new Error(`Photo ${photoNumber} is missing its position.`)
    }
    if (
      !Number.isInteger(row.position)
      || row.position < 1
      || row.position > rows.length
      || positions.has(row.position)
    ) {
      throw new Error(`Photo ${photoNumber} has an invalid position.`)
    }
    positions.add(row.position)

    let url
    try {
      url = new URL(row.url)
    } catch {
      throw new Error(`Photo ${photoNumber} is missing its url.`)
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
      throw new Error(`Photo ${photoNumber} is missing its public url.`)
    }
  })

  return rows
}

export const prepareProductImageRows = (productId, photos, createId = createProductImageId) => {
  const preparedPhotos = ensureNewProductImageIds(photos, createId)
  const rows = preparedPhotos.map((photo, index) => ({
    id: photo.id,
    product_id: productId,
    url: photo.url,
    storage_path: photo.storagePath,
    position: index + 1,
    color: photo.color == null ? null : String(photo.color).trim() || null,
    alt_text: photo.altText == null ? null : String(photo.altText).trim() || null,
  }))

  validateProductImageRows(rows)
  const newRows = []
  const existingRows = []
  preparedPhotos.forEach((photo, index) => {
    if (photo.kind === 'new') newRows.push(rows[index])
    else existingRows.push(rows[index])
  })

  return { photos: preparedPhotos, rows, newRows, existingRows }
}

export const getRemovedProductImageIds = (databasePhotos, formPhotos) => {
  const formIds = new Set(formPhotos.map((photo) => photo.id).filter(Boolean))
  return [...new Set(databasePhotos
    .map((photo) => photo.id)
    .filter((id) => id && !formIds.has(id)))]
}

export const groupPhotosByColor = (photos) => {
  const groups = new Map()
  for (const photo of photos) {
    const key = normalizePhotoColor(photo.color)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(photo)
  }
  return groups
}

export const findOrphanPhotos = (photos, variants) => {
  const productColors = new Set(getDistinctProductColors(variants).map(normalizePhotoColor))
  return photos.filter((photo) => {
    const color = normalizePhotoColor(photo.color)
    return color !== '' && !productColors.has(color)
  })
}

export const getPrimaryPhotoUrl = (product) => {
  const images = product.product_images ?? []
  return images.reduce((primary, image) => (
    !primary || Number(image.position) < Number(primary.position) ? image : primary
  ), null)?.url ?? ''
}
