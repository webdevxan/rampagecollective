import { supabase } from './supabase'

const PRODUCT_SELECT = 'id, category_id, name, slug, base_price_cents, is_active, is_featured, featured_order, created_at, categories(name), product_variants(*), product_images(url, position)'

const requireSupabaseClient = () => {
  if (!supabase) {
    throw new Error("The store isn't connected to its database yet. Check the Supabase environment variables.")
  }

  return supabase
}

export const fetchAdminProducts = async () => {
  const client = requireSupabaseClient()
  const { data, error } = await client
    .from('products')
    .select(PRODUCT_SELECT)
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return (data ?? []).map((product) => ({
    ...product,
    categories: product.categories ?? null,
    product_variants: Array.isArray(product.product_variants) ? product.product_variants : [],
    product_images: Array.isArray(product.product_images) ? product.product_images : [],
  }))
}

export const saveProductActiveStatus = async (productId, isActive) => {
  const client = requireSupabaseClient()
  const { data, error } = await client
    .from('products')
    .update({ is_active: isActive })
    .eq('id', productId)
    .select('id')
    .maybeSingle()

  if (error) {
    throw error
  }
  if (!data) {
    throw Object.assign(new Error('Product status update affected zero rows.'), { code: 'PGRST116' })
  }
}

export const saveVariantStock = async (variantId, stockQuantity) => {
  const client = requireSupabaseClient()
  const { data, error } = await client
    .from('product_variants')
    .update({ stock_quantity: stockQuantity })
    .eq('id', variantId)
    .select('id')
    .maybeSingle()

  if (error) {
    throw error
  }
  if (!data) {
    throw Object.assign(new Error('Variant stock update affected zero rows.'), { code: 'PGRST116' })
  }
}
