import { supabase } from './supabase'
import { generateSlug } from './adminProductFormUtils'

const requireSupabaseClient = () => {
  if (!supabase) {
    throw new Error("The store isn't connected to its database yet. Check the Supabase environment variables.")
  }
  return supabase
}

const fetchAllRows = async (buildQuery) => {
  const rows = []
  const pageSize = 1000
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await buildQuery().range(start, start + pageSize - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if ((data ?? []).length < pageSize) return rows
  }
}

export const slugifyCollection = (value) => generateSlug(value)

export const getMembershipDiff = (originalIds, selectedIds) => {
  const original = new Set(originalIds)
  const selected = new Set(selectedIds)
  return {
    added: [...selected].filter((id) => !original.has(id)),
    removed: [...original].filter((id) => !selected.has(id)),
    unchanged: [...original].filter((id) => selected.has(id)),
  }
}

export const renumberRecords = (records, field) => records.map((record, index) => ({
  ...record,
  [field]: index + 1,
}))

export const fetchAdminCollections = async () => {
  const client = requireSupabaseClient()
  const [collections, memberships] = await Promise.all([
    fetchAllRows(() => client.from('collections')
        .select('id, name, slug, description, image_url, display_order, show_on_home, is_active, created_at, updated_at')
        .order('display_order', { ascending: true })
        .order('name', { ascending: true })),
    fetchAllRows(() => client.from('product_collections').select('collection_id, product_id')),
  ])

  const counts = new Map()
  for (const membership of memberships ?? []) {
    if (!counts.has(membership.collection_id)) counts.set(membership.collection_id, new Set())
    counts.get(membership.collection_id).add(membership.product_id)
  }
  return (collections ?? []).map((collection) => ({
    ...collection,
    product_count: counts.get(collection.id)?.size ?? 0,
  }))
}

export const fetchCollectionEditorData = async (collectionId = null) => {
  const client = requireSupabaseClient()
  const [products, collections, memberRows, collectionResult] = await Promise.all([
    fetchAllRows(() => client.from('products').select('id, name, is_active').order('name', { ascending: true })),
    fetchAllRows(() => client.from('collections').select('id, name, is_active').order('name', { ascending: true })),
    collectionId
      ? fetchAllRows(() => client.from('product_collections').select('product_id').eq('collection_id', collectionId))
      : Promise.resolve([]),
    collectionId
      ? client.from('collections')
        .select('id, name, slug, description, image_url, display_order, show_on_home, is_active')
        .eq('id', collectionId)
        .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ])
  if (collectionResult.error) throw collectionResult.error

  return {
    products,
    collections,
    memberIds: memberRows.map(({ product_id }) => product_id),
    collection: collectionResult.data,
  }
}

export const fetchCollectionMemberships = async (collectionId) => {
  const client = requireSupabaseClient()
  const data = await fetchAllRows(() => client.from('product_collections')
    .select('product_id')
    .eq('collection_id', collectionId))
  return data.map(({ product_id }) => product_id)
}

export const saveCollectionMemberships = async (collectionId, selectedIds) => {
  const client = requireSupabaseClient()
  const originalIds = await fetchCollectionMemberships(collectionId)
  const diff = getMembershipDiff(originalIds, selectedIds)
  if (diff.added.length > 0) {
    const { error } = await client.from('product_collections').insert(
      diff.added.map((productId) => ({ product_id: productId, collection_id: collectionId })),
    )
    if (error) throw error
  }
  if (diff.removed.length > 0) {
    const { error } = await client.from('product_collections')
      .delete()
      .eq('collection_id', collectionId)
      .in('product_id', diff.removed)
    if (error) throw error
  }
  return diff
}

export const fetchProductCollectionIds = async (productId) => {
  const client = requireSupabaseClient()
  const data = await fetchAllRows(() => client.from('product_collections')
    .select('collection_id')
    .eq('product_id', productId))
  return data.map(({ collection_id }) => collection_id)
}

export const saveProductCollectionMemberships = async (productId, selectedIds) => {
  const client = requireSupabaseClient()
  const originalIds = await fetchProductCollectionIds(productId)
  const diff = getMembershipDiff(originalIds, selectedIds)
  if (diff.added.length > 0) {
    const { error } = await client.from('product_collections').insert(
      diff.added.map((collectionId) => ({ product_id: productId, collection_id: collectionId })),
    )
    if (error) throw error
  }
  if (diff.removed.length > 0) {
    const { error } = await client.from('product_collections')
      .delete()
      .eq('product_id', productId)
      .in('collection_id', diff.removed)
    if (error) throw error
  }
  return diff
}

export const insertCollection = async (collection) => {
  const client = requireSupabaseClient()
  const { data: lastCollection, error: orderError } = await client
    .from('collections')
    .select('display_order')
    .order('display_order', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (orderError) throw orderError

  const { data, error } = await client
    .from('collections')
    .insert({ ...collection, display_order: Number(lastCollection?.display_order ?? 0) + 1 })
    .select('id')
    .single()
  if (error) throw error
  return data.id
}

export const updateCollection = async (collectionId, collection) => {
  const { data, error } = await requireSupabaseClient()
    .from('collections')
    .update(collection)
    .eq('id', collectionId)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw Object.assign(new Error('Collection update affected zero rows.'), { code: 'PGRST116' })
}

export const checkCollectionSlugAvailable = async (slug, excludeId = null) => {
  let query = requireSupabaseClient().from('collections').select('id').eq('slug', slug)
  if (excludeId) query = query.neq('id', excludeId)
  const { data, error } = await query.maybeSingle()
  if (error) throw error
  return !data
}

export const saveCollectionField = async (collectionId, field, value) => {
  const { data, error } = await requireSupabaseClient()
    .from('collections')
    .update({ [field]: value })
    .eq('id', collectionId)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw Object.assign(new Error('Collection update affected zero rows.'), { code: 'PGRST116' })
}

export const saveCollectionOrder = async (collections) => {
  const client = requireSupabaseClient()
  for (const collection of collections) {
    const { data, error } = await client.from('collections')
      .update({ display_order: collection.display_order })
      .eq('id', collection.id)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) throw Object.assign(new Error('Collection reorder affected zero rows.'), { code: 'PGRST116' })
  }
}

export const deleteCollection = async (collectionId) => {
  const { data: memberships, error: membershipError } = await requireSupabaseClient()
    .from('product_collections')
    .select('product_id')
    .eq('collection_id', collectionId)
  if (membershipError) throw membershipError

  const { error: removeMembershipsError } = await requireSupabaseClient()
    .from('product_collections')
    .delete()
    .eq('collection_id', collectionId)
  if (removeMembershipsError) throw removeMembershipsError

  const { data, error } = await requireSupabaseClient()
    .from('collections')
    .delete()
    .eq('id', collectionId)
    .select('id')
    .maybeSingle()
  if (error || !data) {
    if (memberships?.length) {
      const { error: restoreError } = await requireSupabaseClient()
        .from('product_collections')
        .insert(memberships.map(({ product_id }) => ({ product_id, collection_id: collectionId })))
      if (restoreError) {
        const failure = error ?? Object.assign(new Error('Collection delete affected zero rows.'), { code: 'PGRST116' })
        failure.restoreError = restoreError
        throw failure
      }
    }
    if (error) throw error
    throw Object.assign(new Error('Collection delete affected zero rows.'), { code: 'PGRST116' })
  }
}

export const fetchFeaturedProducts = async () => {
  const client = requireSupabaseClient()
  return fetchAllRows(() => client.from('products')
    .select('id, name, slug, is_active, is_featured, featured_order, product_images(url, position)')
    .eq('is_featured', true)
    .order('featured_order', { ascending: true, nullsFirst: false })
    .order('name', { ascending: true }))
}

export const fetchAdminProductOptions = async () => {
  const client = requireSupabaseClient()
  return fetchAllRows(() => client.from('products')
    .select('id, name, slug, is_active, is_featured, featured_order, product_images(url, position)')
    .order('name', { ascending: true }))
}

export const saveFeaturedOrder = async (products) => {
  const client = requireSupabaseClient()
  for (const product of products) {
    const { data, error } = await client.from('products')
      .update({ featured_order: product.featured_order })
      .eq('id', product.id)
      .eq('is_featured', true)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) throw Object.assign(new Error('Featured product reorder affected zero rows.'), { code: 'PGRST116' })
  }
}

export const setProductFeatured = async (productId, isFeatured) => {
  const client = requireSupabaseClient()
  const products = await fetchFeaturedProducts()
  if (isFeatured) {
    const normalized = renumberRecords(products, 'featured_order')
    try {
      await saveFeaturedOrder(normalized)
      const { data, error } = await client.from('products')
        .update({ is_featured: true, featured_order: normalized.length + 1 })
        .eq('id', productId)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw Object.assign(new Error('Product feature update affected zero rows.'), { code: 'PGRST116' })
    } catch (error) {
      try {
        await saveFeaturedOrder(products)
      } catch (rollbackError) {
        error.rollbackError = rollbackError
      }
      throw error
    }
    return
  }

  try {
    const { data, error } = await client.from('products')
      .update({ is_featured: false, featured_order: null })
      .eq('id', productId)
      .select('id')
      .maybeSingle()
    if (error) throw error
    if (!data) throw Object.assign(new Error('Product feature update affected zero rows.'), { code: 'PGRST116' })
    await saveFeaturedOrder(renumberRecords(products.filter(({ id }) => id !== productId), 'featured_order'))
  } catch (error) {
    try {
      const previousProduct = products.find(({ id }) => id === productId)
      if (previousProduct) {
        const { error: restoreError } = await client.from('products')
          .update({ is_featured: true, featured_order: previousProduct.featured_order })
          .eq('id', productId)
        if (restoreError) throw restoreError
      }
      await saveFeaturedOrder(products)
    } catch (rollbackError) {
      error.rollbackError = rollbackError
    }
    throw error
  }
}
