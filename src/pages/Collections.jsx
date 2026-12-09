import { Link } from 'react-router-dom'
import { useCollections } from '../hooks/useCollections'
import { getCollectionsToDisplay, COLLECTIONS_PAGE_FALLBACKS } from '../lib/storefrontSelectors'

export function CollectionDetailPage() {
  return (
    <main className="mx-auto max-w-7xl px-6 py-16 md:px-10 md:py-24">
      <div className="mb-12">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.32em] text-muted">
          Collection
        </p>
        <h1 className="font-sans text-4xl font-bold text-charcoal md:text-6xl">
          Coming Soon
        </h1>
      </div>
      <div className="rounded-[2rem] border border-charcoal/15 bg-white p-8 text-muted">
        This collection detail page is being prepared for the next capsule release.
      </div>
    </main>
  )
}

function CollectionsPage() {
  const { data, loading, error, stale } = useCollections()
  const collections = getCollectionsToDisplay(data, loading, error || stale, COLLECTIONS_PAGE_FALLBACKS)

  return (
    <main className="mx-auto max-w-7xl px-6 py-16 md:px-10 md:py-24">
      <div className="mb-12">
        <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.32em] text-muted">
          Explore
        </p>
        <h1 className="font-sans text-4xl font-bold text-charcoal md:text-6xl">
          Collections
        </h1>
      </div>

      <div className="space-y-16">
        {collections.map((collection) => (
          <section key={collection.name} className="border-t border-charcoal/15 pt-12">
            <div className="mb-8 grid gap-8 lg:grid-cols-[1fr_1.2fr]">
              <div>
                <Link to={`/collections/${collection.slug}`}>
                  <h2 className="font-sans text-3xl font-bold text-charcoal md:text-4xl">
                    {collection.name}
                  </h2>
                </Link>
              </div>
              <Link to={`/collections/${collection.slug}`}>
                <p className="text-lg text-muted">{collection.description ?? collection.desc}</p>
              </Link>
            </div>

            {collection.items && (
              <div className="mobile-snap-row md:grid md:gap-6 md:grid-cols-2 xl:grid-cols-4">
                {collection.items.map((item) => (
                  <div
                    key={item}
                    className="mobile-snap-card flex min-h-[240px] flex-col justify-end border border-charcoal/20 bg-white p-6 md:min-h-[240px]"
                  >
                    <div className="collection-card-visual relative overflow-hidden bg-[#e8e4df] md:mb-4 md:h-32">
                      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.04),transparent_65%)]" />
                      <span className="coming-soon-placeholder absolute inset-0 flex items-center justify-center px-2 text-center font-gothic text-charcoal/80 drop-shadow-[0_1px_0_rgba(255,255,255,0.3)]">
                        COMING<br />SOON
                      </span>
                    </div>
                    <p className="collection-card-meta mb-3 font-medium uppercase text-muted">
                      {collection.name}
                    </p>
                    <h3 className="font-sans text-lg font-semibold text-charcoal">{item}</h3>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    </main>
  )
}

export default CollectionsPage
