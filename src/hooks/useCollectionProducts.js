import { fetchActiveProductsInCollection } from '../lib/products'
import { useStorefrontData } from './useStorefrontData'

const EMPTY_PRODUCTS = []
const COLLECTION_PRODUCT_REALTIME_TABLES = [
  'collections',
  'product_collections',
  'products',
  'product_variants',
  'product_images',
]

export function useCollectionProducts(collectionId) {
  return useStorefrontData({
    queryKey: collectionId ?? 'no-collection',
    queryName: 'storefront-collection-products',
    emptyData: EMPTY_PRODUCTS,
    fetchData: () => fetchActiveProductsInCollection(collectionId),
    realtimeTables: COLLECTION_PRODUCT_REALTIME_TABLES,
  })
}
