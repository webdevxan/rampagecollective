import { fetchActiveProducts } from '../lib/products'
import { useStorefrontData } from './useStorefrontData'

const EMPTY_PRODUCTS = []

export function useProducts() {
  return useStorefrontData({
    queryKey: 'products',
    queryName: 'storefront-products',
    emptyData: EMPTY_PRODUCTS,
    fetchData: fetchActiveProducts,
  })
}
