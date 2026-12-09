import { fetchActiveCollections } from '../lib/collections'
import { useStorefrontData } from './useStorefrontData'

const EMPTY_COLLECTIONS = []
const COLLECTION_REALTIME_TABLES = ['collections', 'product_collections']

export function useCollections() {
  return useStorefrontData({
    queryKey: 'collections',
    queryName: 'storefront-collections',
    emptyData: EMPTY_COLLECTIONS,
    fetchData: fetchActiveCollections,
    realtimeTables: COLLECTION_REALTIME_TABLES,
  })
}
