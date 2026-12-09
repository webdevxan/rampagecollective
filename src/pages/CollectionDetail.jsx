import { useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import ProductCard from '../components/ProductCard'
import { useCollectionProducts } from '../hooks/useCollectionProducts'
import { useCollections } from '../hooks/useCollections'
import { describeShopError } from '../lib/describeShopError'
import { getPageTitle } from '../seo'
import { getCollectionPageState } from '../lib/storefrontSelectors'

function CollectionDetailPage() {
  const { slug } = useParams()
  const location = useLocation()
  const {
    data: collections,
    loading: collectionsLoading,
    error: collectionsError,
    stale: collectionsStale,
    refetch: refetchCollections,
  } = useCollections()
  const collection = collections.find((item) => item.slug === slug)
  const {
    data: products,
    loading: productsLoading,
    error: productsError,
    stale: productsStale,
    refetch: refetchProducts,
  } = useCollectionProducts(collection?.id)
  const pageState = getCollectionPageState({
    loading: collectionsLoading || (Boolean(collection) && productsLoading),
    error: collectionsError || collectionsStale || (collection && (productsError || productsStale)),
    collection,
    products,
  })

  useEffect(() => {
    const robotsMeta = document.createElement('meta')
    robotsMeta.name = 'robots'
    robotsMeta.content = 'noindex, nofollow'
    robotsMeta.dataset.collectionRobots = 'true'
    document.head.appendChild(robotsMeta)
    return () => robotsMeta.remove()
  }, [])

  useEffect(() => {
    if (collection) {
      document.title = getPageTitle(location.pathname, { collectionName: collection.name })
    }
  }, [collection, location.pathname])

  const heading = collection?.name ?? (pageState === 'not-found' ? 'Collection not found' : 'Collection')

  return (
    <main className="mx-auto max-w-7xl px-6 py-16 md:px-10 md:py-24">
      <div className="mb-12">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.32em] text-muted">
          Collection
        </p>
        <h1 className="font-sans text-4xl font-bold text-charcoal md:text-6xl">
          {heading}
        </h1>
        {collection?.description && <p className="mt-4 max-w-3xl text-lg text-muted">{collection.description}</p>}
      </div>

      {pageState === 'loading' ? (
        <div className="rounded-2xl border border-charcoal/15 bg-white p-8 text-center text-sm uppercase tracking-[0.28em] text-muted">
          Loading products…
        </div>
      ) : pageState === 'error' ? (
        <div className="rounded-2xl border border-dashed border-charcoal/25 bg-white p-12 text-center">
          <p className="text-muted">{describeShopError(collectionsError ?? productsError)}</p>
          <button
            type="button"
            onClick={() => {
              void refetchCollections()
              void refetchProducts()
            }}
            className="mt-6 inline-flex items-center justify-center border border-charcoal/20 px-6 py-3 text-[10px] font-medium uppercase tracking-[0.28em] text-charcoal transition-colors hover:bg-charcoal hover:text-bone"
          >
            Try again
          </button>
        </div>
      ) : pageState === 'not-found' ? (
        <div className="rounded-2xl border border-charcoal/15 bg-white p-8 text-center text-muted">
          <Link to="/collections" className="mt-4 inline-flex items-center justify-center underline underline-offset-4">
            Back to collections
          </Link>
        </div>
      ) : pageState === 'empty' ? (
        <div className="rounded-2xl border border-charcoal/15 bg-white p-8 text-center text-muted">
          <p>No products in this collection yet.</p>
          <Link to="/shop" className="mt-4 inline-flex items-center justify-center underline underline-offset-4">
            Shop all products
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => (
            <ProductCard key={product.id ?? product.slug} product={product} />
          ))}
        </div>
      )}
    </main>
  )
}

export default CollectionDetailPage
