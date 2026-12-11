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
