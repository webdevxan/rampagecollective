import { supabase } from './supabase'
import { orderProductImages } from './productImages'

const CURRENCY_CODE = 'USD'
export const PRODUCT_SELECT = 'id, category_id, name, slug, short_description, description, details, tags, base_price_cents, compare_at_price_cents, is_active, is_featured, featured_order, created_at, updated_at, categories(name, slug), product_variants(*), product_images(url, color, alt_text, position)'

export const SUPABASE_NOT_CONFIGURED_MESSAGE =
  "The store isn't connected to its database yet. Check the Supabase environment variables."

export const isSupabaseConfigured = () =>
  Boolean(import.meta.env.VITE_SUPABASE_URL?.trim() && import.meta.env.VITE_SUPABASE_ANON_KEY?.trim())

export const formatPrice = (cents) => {
  const amount = Number(cents ?? 0) / 100

  if (Number.isNaN(amount)) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: CURRENCY_CODE,
    }).format(0)
  }

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: CURRENCY_CODE,
  }).format(amount)
}

export const getEffectivePriceCents = (product, variant) =>
  Number(variant?.price_override_cents ?? product.base_price_cents ?? 0)

export const getLowestEffectivePriceCents = (product) => {
  const variants = product.product_variants ?? []
  if (variants.length === 0) {
    return Number(product.base_price_cents ?? 0)
  }

  return Math.min(...variants.map((variant) => getEffectivePriceCents(product, variant)))
}

export const normalizeProductRecord = (product = {}) => ({
  ...product,
  product_images: orderProductImages(product.product_images),
  categories: product.categories ?? null,
  product_variants: Array.isArray(product.product_variants) ? product.product_variants : [],
})

export const normalizeVariantGroups = (variants = []) => {
  const uniqueValues = (key) => [...new Set(
    variants
      .map((variant) => variant?.[key])
      .filter((value) => typeof value === 'string' && value.trim() !== ''),
  )]

  return {
    size: uniqueValues('size'),
    color: uniqueValues('color'),
  }
}

const requireSupabaseClient = () => {
  if (!supabase) {
    throw new Error(SUPABASE_NOT_CONFIGURED_MESSAGE)
  }

  return supabase
}

export const fetchActiveProducts = async () => {
  const client = requireSupabaseClient()
  const { data, error } = await client
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('is_active', true)
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return (data ?? []).map(normalizeProductRecord)
}

export const fetchProductBySlug = async (slug) => {
  if (!slug) {
    return null
  }

  const client = requireSupabaseClient()
  const { data, error } = await client
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('is_active', true)
    .eq('slug', slug)
    .maybeSingle()

  if (error) {
    throw error
  }

  return data ? normalizeProductRecord(data) : null
}

export const fetchActiveProductsInCollection = async (collectionId) => {
  if (!collectionId) return []

  const { data, error } = await requireSupabaseClient()
    .from('product_collections')
    .select(`products!inner(${PRODUCT_SELECT})`)
    .eq('collection_id', collectionId)
    .eq('products.is_active', true)
    .order('created_at', { ascending: false, referencedTable: 'products' })

  if (error) throw error
  return (data ?? [])
    .map(({ products }) => products)
    .filter(Boolean)
    .map(normalizeProductRecord)
}

export const fetchProductWithVariantsBySlug = fetchProductBySlug
