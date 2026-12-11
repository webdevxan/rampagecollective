import { supabase } from './supabase'
import { validateProductImageRows } from './adminProductPhotoUtils'

const requireSupabaseClient = () => {
  if (!supabase) {
    throw new Error("The store isn't connected to its database yet. Check the Supabase environment variables.")
  }

  return supabase
}

export const fetchProductEditorCategories = async () => {
  const { data, error } = await requireSupabaseClient()
    .from('categories')
    .select('id, name, slug')
    .order('name', { ascending: true })

  if (error) throw error
  return data ?? []
}

export const fetchProductForEditing = async (productId) => {
  const { data, error } = await requireSupabaseClient()
    .from('products')
    .select('id, category_id, name, slug, short_description, description, details, tags, base_price_cents, compare_at_price_cents, is_active, is_featured, featured_order, product_variants(*)')
    .eq('id', productId)
    .maybeSingle()

  if (error) throw error
  return data
}

export const fetchProductImages = async (productId) => {
  const { data, error } = await requireSupabaseClient()
    .from('product_images')
    .select('id, product_id, url, storage_path, color, alt_text, position, created_at')
    .eq('product_id', productId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) throw error
  return data ?? []
}

export const saveProductImages = async (productId, newRows = [], existingRows = []) => {
  const rows = [...newRows, ...existingRows]
  validateProductImageRows(rows)
  if (rows.some((row) => row.product_id !== productId)) {
    throw new Error('A product photo belongs to a different product.')
  }
  if (newRows.some((row) => existingRows.some((existing) => existing.id === row.id))) {
    throw new Error('A product photo cannot be both new and existing.')
  }

  const client = requireSupabaseClient()
  const savedRows = []

  if (newRows.length > 0) {
    const { data, error } = await client
      .from('product_images')
      .upsert(newRows, { onConflict: 'id', defaultToNull: false })
      .select('id, product_id, url, storage_path, color, alt_text, position, created_at')

    if (error) throw error
    if (!Array.isArray(data) || data.length !== newRows.length) {
      throw new Error('Saving product photos did not return all inserted rows.')
    }
    savedRows.push(...data)
  }

  for (const row of existingRows) {
    const { data, error } = await client
      .from('product_images')
      .update(row)
      .eq('product_id', productId)
      .eq('id', row.id)
      .select('id, product_id, url, storage_path, color, alt_text, position, created_at')
      .maybeSingle()

    if (error) throw error
    if (!data) {
      throw Object.assign(new Error(`Photo ${row.position} update affected zero rows.`), {
        code: 'PGRST116',
      })
    }
    savedRows.push(data)
  }

  return savedRows
}

export const deleteProductImages = async (productId, imageIds) => {
  if (imageIds.length === 0) return []

  const { data, error } = await requireSupabaseClient()
    .from('product_images')
    .delete()
    .eq('product_id', productId)
    .in('id', imageIds)
    .select('id, storage_path')

  if (error) throw error
  return data ?? []
}

export const insertProductCategory = async (name, slug) => {
  const { data, error } = await requireSupabaseClient()
    .from('categories')
    .insert({ name, slug })
    .select('id, name, slug')
    .single()

  if (error) throw error
  return data
}

export const insertProduct = async (product) => {
  const { data, error } = await requireSupabaseClient()
    .from('products')
    .insert(product)
    .select('id')
    .single()

  if (error) throw error
  return data
}

export const updateProduct = async (productId, product) => {
  const { data, error } = await requireSupabaseClient()
    .from('products')
    .update(product)
    .eq('id', productId)
    .select('id')
    .maybeSingle()

  if (error) throw error
  if (!data) throw Object.assign(new Error('Product update affected zero rows.'), { code: 'PGRST116' })
}

export const insertProductVariants = async (productId, variants) => {
  if (variants.length === 0) return

  const { error } = await requireSupabaseClient()
    .from('product_variants')
    .insert(variants.map((variant) => ({
      size: variant.size ?? null,
      color: variant.color ?? null,
      sku: variant.sku,
      stock_quantity: variant.stock_quantity,
      low_stock_threshold: variant.low_stock_threshold,
      price_override_cents: variant.price_override_cents ?? null,
      product_id: productId,
    })))

  if (error) throw error
}

const variantFields = [
  'size',
  'color',
  'sku',
  'stock_quantity',
  'low_stock_threshold',
  'price_override_cents',
]

const variantValuesEqual = (left, right) =>
  variantFields.every((field) => (left[field] ?? null) === (right[field] ?? null))

export const syncProductVariants = async (productId, variants, originalVariants) => {
  const client = requireSupabaseClient()
  const currentIds = new Set(variants.filter((variant) => variant.id).map((variant) => variant.id))
  const removedIds = originalVariants
    .filter((variant) => !currentIds.has(variant.id))
    .map((variant) => variant.id)

  for (const variant of variants.filter((item) => item.id)) {
    const original = originalVariants.find((item) => item.id === variant.id)
    if (original && variantValuesEqual(variant, original)) continue

    const { data, error } = await client
      .from('product_variants')
      .update(Object.fromEntries(variantFields.map((field) => [field, variant[field] ?? null])))
      .eq('product_id', productId)
      .eq('id', variant.id)
      .select('id')
      .maybeSingle()

    if (error) throw error
    if (!data) throw Object.assign(new Error('Product variant update affected zero rows.'), { code: 'PGRST116' })
  }

  const newVariants = variants
    .filter((variant) => !variant.id)
    .map((variant) => ({
      ...Object.fromEntries(variantFields.map((field) => [field, variant[field] ?? null])),
      product_id: productId,
    }))

  if (newVariants.length > 0) {
    const { error } = await client.from('product_variants').insert(newVariants)
    if (error) throw error
  }

  if (removedIds.length > 0) {
    const { data, error } = await client
      .from('product_variants')
      .delete()
      .eq('product_id', productId)
      .in('id', removedIds)
      .select('id')
    if (error) throw error
    if (!data?.length) {
      throw Object.assign(new Error('Product variant delete affected zero rows.'), { code: 'PGRST116' })
    }
  }
}

export const deleteProduct = async (productId) => {
  const { data, error } = await requireSupabaseClient()
    .from('products')
    .delete()
    .eq('id', productId)
    .select('id')
    .maybeSingle()

  if (error) throw error
  if (!data) throw Object.assign(new Error('Product delete affected zero rows.'), { code: 'PGRST116' })
}
