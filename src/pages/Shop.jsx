import { Link } from 'react-router-dom'
import { useProducts } from '../hooks/useProducts'
import ProductCard from '../components/ProductCard'
import { describeShopError } from '../lib/describeShopError'

function ShopPage() {
  const { data: products, loading, error, stale, refetch } = useProducts()

  return (
    <main className="mx-auto max-w-7xl px-6 py-16 md:px-10 md:py-24">
      <div className="mb-10">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.32em] text-muted">
          Shop all
        </p>
        <h1 className="font-sans text-4xl font-bold text-charcoal md:text-6xl">
          The Collection
        </h1>
      </div>

      <div className="mb-10 flex flex-wrap gap-3 text-[10px] font-medium uppercase tracking-[0.28em] text-muted">
        {['All', 'New Arrivals', 'Essentials', 'Outerwear', 'Accessories', 'Sale'].map((filter) => (
          <button
            key={filter}
            type="button"
            className="border border-charcoal/15 bg-white px-4 py-3 transition-colors hover:border-charcoal hover:text-charcoal"
          >
            {filter}
          </button>
        ))}
      </div>

      {stale && (
        <p className="mb-4 text-sm text-muted" role="status">
          Couldn't refresh. Showing the last loaded information.
        </p>
      )}

      {loading ? (
        <div className="rounded-2xl border border-charcoal/15 bg-white p-8 text-center text-sm uppercase tracking-[0.28em] text-muted">
          Loading products…
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-dashed border-charcoal/25 bg-white p-12 text-center">
          <p className="text-muted">{describeShopError(error)}</p>
          <button
            type="button"
            onClick={refetch}
            className="mt-6 inline-flex items-center justify-center border border-charcoal/20 px-6 py-3 text-[10px] font-medium uppercase tracking-[0.28em] text-charcoal transition-colors hover:bg-charcoal hover:text-bone"
          >
            Try again
          </button>
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-charcoal/25 bg-white p-12 text-center">
          <h2 className="font-sans text-2xl font-semibold text-charcoal">No products yet</h2>
        </div>
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {products.map((product) => (
              <ProductCard key={product.id ?? product.slug} product={product} />
            ))}
          </div>
        </>
      )}

      <div className="mt-16 rounded-[2rem] bg-charcoal px-8 py-12 text-bone md:px-12">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.32em] text-[#a8a6a0]">
              Built for motion
            </p>
            <h2 className="font-sans text-3xl font-bold">Need a capsule edit?</h2>
          </div>
          <Link to="/drops" className="inline-flex items-center justify-center border border-bone/30 px-6 py-3 text-[10px] font-medium uppercase tracking-[0.28em] text-bone transition-colors hover:bg-bone hover:text-charcoal">
            Explore drops
          </Link>
        </div>
      </div>
    </main>
  )
}

export default ShopPage
