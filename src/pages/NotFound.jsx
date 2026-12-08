import { useEffect } from 'react'
import { Link } from 'react-router-dom'

function NotFoundPage() {
  useEffect(() => {
    document.title = 'Page not found'
    const robotsMeta = document.createElement('meta')
    robotsMeta.name = 'robots'
    robotsMeta.content = 'noindex'
    robotsMeta.dataset.notFoundRobots = 'true'
    document.head.appendChild(robotsMeta)

    return () => robotsMeta.remove()
  }, [])

  return (
    <main data-not-found-page className="mx-auto max-w-6xl px-6 py-24 text-center md:px-10 md:py-32">
      <p className="mb-4 text-[10px] font-medium uppercase tracking-[0.32em] text-muted">
        Rampage Collective
      </p>
      <h1 className="font-sans text-4xl font-bold text-charcoal md:text-6xl">Page not found</h1>
      <p className="mx-auto mt-5 max-w-lg text-muted">
        We couldn’t find that page. It may have moved or the link may be out of date.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          to="/shop"
          className="inline-flex items-center justify-center border border-charcoal/20 px-6 py-3 text-[10px] font-medium uppercase tracking-[0.28em] text-charcoal transition-colors hover:bg-charcoal hover:text-bone"
        >
          Shop all
        </Link>
        <Link
          to="/"
          className="inline-flex items-center justify-center border border-charcoal/20 px-6 py-3 text-[10px] font-medium uppercase tracking-[0.28em] text-charcoal transition-colors hover:bg-charcoal hover:text-bone"
        >
          Home
        </Link>
      </div>
    </main>
  )
}

export default NotFoundPage
