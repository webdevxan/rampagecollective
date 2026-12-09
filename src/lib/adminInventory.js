import { supabase } from './supabase'
import { normalizeProductRecord } from './products'

const PRODUCT_SELECT = 'id, category_id, name, slug, images, base_price_cents, is_active, is_featured, featured_order, created_at, categories(name), product_variants(*)'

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

  return (data ?? []).map(normalizeProductRecord)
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
