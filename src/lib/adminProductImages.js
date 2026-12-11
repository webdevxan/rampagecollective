import { supabase } from './supabase'

export const PRODUCT_IMAGE_BUCKET = 'product-images'
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_PRODUCT_IMAGES = 8
export const MAX_PRODUCT_IMAGE_EDGE = 1600

const imageTypes = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

const requireSupabaseClient = () => {
  if (!supabase) {
    throw new Error("The store isn't connected to its database yet. Check the Supabase environment variables.")
  }

  return supabase
}

export const prepareProductImage = async (file) => {
  const original = {
    body: file,
    contentType: file.type,
    extension: imageTypes[file.type],
  }

  try {
    const bitmap = await createImageBitmap(file)
    try {
      const longestEdge = Math.max(bitmap.width, bitmap.height)
      if (longestEdge <= MAX_PRODUCT_IMAGE_EDGE) return original

      const scale = MAX_PRODUCT_IMAGE_EDGE / longestEdge
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(bitmap.width * scale)
      canvas.height = Math.round(bitmap.height * scale)

      const context = canvas.getContext('2d')
      if (!context) throw new Error('Could not prepare image canvas.')
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      const webp = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (!blob || blob.type !== 'image/webp') {
            reject(new Error('Could not encode the resized image as WebP.'))
            return
          }
          resolve(blob)
        }, 'image/webp', 0.85)
      })

      return { body: webp, contentType: 'image/webp', extension: 'webp' }
    } finally {
      bitmap.close()
    }
  } catch {
    return original
  }
}

export const uploadProductImage = async (productId, file) => {
  const client = requireSupabaseClient()
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('A secure browser context is required to upload photos.')
  }

  const prepared = await prepareProductImage(file)
  const path = `products/${productId}/${globalThis.crypto.randomUUID()}.${prepared.extension}`
  const { error } = await client.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .upload(path, prepared.body, {
      upsert: false,
      contentType: prepared.contentType,
    })

  if (error) throw error

  const { data } = client.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(path)
  if (!data?.publicUrl) {
    try {
      await removeUnreferencedProductImagePaths(productId, [path])
    } catch (cleanupError) {
      throw new Error(
        `Could not create a public URL for the uploaded photo. Cleanup failed: ${
          cleanupError?.message ?? String(cleanupError)
        }`,
        { cause: cleanupError },
      )
    }
    throw new Error('Could not create a public URL for the uploaded photo.')
  }

  return { path, url: data.publicUrl }
}

export const getProductImageStoragePath = (publicUrl, productId) => {
  try {
    const pathname = new URL(publicUrl).pathname
    const bucketMarker = `/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/`
    const markerIndex = pathname.indexOf(bucketMarker)
    if (markerIndex < 0) return null

    const path = decodeURIComponent(pathname.slice(markerIndex + bucketMarker.length))
    const segments = path.split('/')
    const safePath = segments.every((segment) => segment && segment !== '.' && segment !== '..')
    return safePath && path.startsWith(`products/${productId}/`) ? path : null
  } catch {
    return null
  }
}

export const removeProductImagePaths = async (productId, paths) => {
  const client = requireSupabaseClient()
  const prefix = `products/${productId}/`
  const safePaths = [...new Set(
    (Array.isArray(paths) ? paths : []).filter((path) => (
      typeof path === 'string'
      && path.startsWith(prefix)
      && path.split('/').every((segment) => segment && segment !== '.' && segment !== '..')
    )),
  )]
  if (safePaths.length === 0) return

  for (let index = 0; index < safePaths.length; index += 100) {
    const { error } = await client.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .remove(safePaths.slice(index, index + 100))
    if (error) throw error
  }
}

export const removeUnreferencedProductImagePaths = async (productId, paths) => {
  const prefix = `products/${productId}/`
  const safePaths = [...new Set(
    (Array.isArray(paths) ? paths : []).filter((path) => (
      typeof path === 'string'
      && path.startsWith(prefix)
      && path.split('/').every((segment) => segment && segment !== '.' && segment !== '..')
    )),
  )]
  if (safePaths.length === 0) return []

  const { data, error } = await requireSupabaseClient()
    .from('product_images')
    .select('storage_path')
    .in('storage_path', safePaths)

  if (error) throw error
  if (!Array.isArray(data)) {
    throw new Error('Could not verify whether product photo files are still in use.')
  }
  const referencedPaths = new Set(data
    .map((row) => row.storage_path)
    .filter(Boolean))
  const unreferencedPaths = safePaths.filter((path) => !referencedPaths.has(path))

  await removeProductImagePaths(productId, unreferencedPaths)
  return unreferencedPaths
}

export const removeProductImageUrls = async (productId, urls) => {
  const paths = urls
    .map((url) => getProductImageStoragePath(url, productId))
    .filter(Boolean)

  await removeProductImagePaths(productId, paths)
}

const listProductImagePaths = async (client, folder) => {
  const storage = client.storage.from(PRODUCT_IMAGE_BUCKET)
  const files = []
  const folders = []
  const pageSize = 100

  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await storage.list(folder, { limit: pageSize, offset })
    if (error) throw error

    for (const entry of data ?? []) {
      if (entry.id == null) folders.push(`${folder}/${entry.name}`)
      else files.push(`${folder}/${entry.name}`)
    }

    if (!data || data.length < pageSize) break
  }

  for (const nestedFolder of folders) {
    files.push(...await listProductImagePaths(client, nestedFolder))
  }

  return files
}

export const removeAllProductImages = async (productId) => {
  const client = requireSupabaseClient()
  const folder = `products/${productId}`
  const paths = await listProductImagePaths(client, folder)
  await removeProductImagePaths(productId, paths)
}
