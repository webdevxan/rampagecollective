export const HOME_COLLECTION_FALLBACKS = [
  { name: 'Core Essentials', slug: 'core-essentials', description: 'Timeless basics for everyday motion.' },
  { name: 'Vandal Series', slug: 'vandal-series', description: 'Limited editions with loud character.' },
  { name: 'Global Capsule', slug: 'global-capsule', description: 'International silhouettes and textures.' },
  { name: 'Sale', slug: 'sale', description: 'Last chance pieces from the archive.' },
]

export const COLLECTIONS_PAGE_FALLBACKS = [
  {
    name: 'Core Essentials',
    slug: 'core-essentials',
    description: 'The foundation of any Rampage wardrobe. Elevated basics designed for everyday motion — timeless pieces that never go out of rotation.',
    items: ['Signal Tee', 'Utility Pant', 'Overdye Crew', 'Standard Shirt'],
  },
  {
    name: 'Vandal Series',
    slug: 'vandal-series',
    description: 'Seasonal drops with bold attitude. Limited-run pieces that push silhouettes and storytelling — designed to make an impact.',
    items: ['Impact Jacket', 'Vandal Hoodie', 'Motion Vest', 'Rebel Pants'],
  },
  {
    name: 'Global Capsule',
    slug: 'global-capsule',
    description: 'Curated selections inspired by worldwide city culture. Cross-continental references meet local execution.',
    items: ['Tokyo Overshirt', 'Berlin Cargo', 'London Coach', 'Seoul Backpack'],
  },
]

export const getCollectionsToDisplay = (data, loading, error, fallback) =>
  loading || error || !data?.length ? fallback : data

export const getHomeCollectionsToDisplay = (data, loading, error) => {
  if (loading || error || !data?.length) return HOME_COLLECTION_FALLBACKS
  const homeCollections = data.filter((collection) => collection.show_on_home)
  return homeCollections.length > 0 ? homeCollections : HOME_COLLECTION_FALLBACKS
}

export const selectFeaturedProducts = (products = []) => products
  .filter((product) => product.is_featured)
  .sort((left, right) => {
    const leftOrder = left.featured_order
    const rightOrder = right.featured_order
    if (leftOrder == null && rightOrder != null) return 1
    if (leftOrder != null && rightOrder == null) return -1
    if (leftOrder != null && rightOrder != null && leftOrder !== rightOrder) {
      return Number(leftOrder) - Number(rightOrder)
    }
    return new Date(right.created_at ?? 0).getTime() - new Date(left.created_at ?? 0).getTime()
  })
  .slice(0, 6)

export const getCollectionPageState = ({ loading, error, collection, products }) => {
  if (loading) return 'loading'
  if (error) return 'error'
  if (!collection) return 'not-found'
  if (!products?.length) return 'empty'
  return 'products'
}
