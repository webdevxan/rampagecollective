export const normalizePhotoColor = (color) =>
  String(color ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

export const orderProductImages = (images) => (Array.isArray(images) ? images : [])
  .map((image, index) => ({ image, index }))
  .sort((left, right) => (
    Number(left.image.position ?? Number.POSITIVE_INFINITY)
      - Number(right.image.position ?? Number.POSITIVE_INFINITY)
    || left.index - right.index
  ))
  .map(({ image }) => image)

export const getCardImage = (product, index = 0) =>
  orderProductImages(product?.product_images)[index] ?? null

export const getGalleryImages = (product, color) => {
  const images = orderProductImages(product?.product_images)
  const colors = new Set(
    (product?.product_variants ?? [])
      .map((variant) => normalizePhotoColor(variant.color))
      .filter(Boolean),
  )

  if (colors.size <= 1 || !normalizePhotoColor(color)) return images

  const selectedColor = normalizePhotoColor(color)
  const taggedImages = images.filter((image) => (
    normalizePhotoColor(image.color) === selectedColor
  ))
  if (taggedImages.length === 0) return images

  return [
    ...taggedImages,
    ...images.filter((image) => !normalizePhotoColor(image.color)),
  ]
}
