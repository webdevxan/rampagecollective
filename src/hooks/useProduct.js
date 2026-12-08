import { fetchProductWithVariantsBySlug } from '../lib/products'
import { useStorefrontData } from './useStorefrontData'

export function useProduct(slug) {
  return useStorefrontData({
    queryKey: `product:${slug ?? ''}`,
    queryName: 'storefront-product',
    emptyData: null,
    fetchData: () => fetchProductWithVariantsBySlug(slug),
  })
}
