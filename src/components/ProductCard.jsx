import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  formatPrice,
  getLowestEffectivePriceCents,
} from '../lib/products'
import { getCardImage } from '../lib/productImages'

function ProductCard({ product }) {
  const [hovered, setHovered] = useState(false)
  const primaryPhoto = getCardImage(product)
  const secondaryPhoto = getCardImage(product, 1)
  const displayedPhoto = hovered && secondaryPhoto ? secondaryPhoto : primaryPhoto
  const variants = product.product_variants ?? []
  const soldOut = variants.length > 0 && variants.every(
    (variant) => Number(variant.stock_quantity ?? 0) <= 0,
  )

  return (
    <Link
      to={`/products/${product.slug}`}
      onMouseEnter={() => {
        if (secondaryPhoto) setHovered(true)
      }}
      onMouseLeave={() => setHovered(false)}
      className="group block overflow-hidden border border-charcoal/20 bg-white transition-transform duration-200 hover:-translate-y-1"
    >
      <div className="relative h-72 overflow-hidden bg-[#e8e4df]">
        {soldOut && (
          <span className="absolute right-4 top-4 z-10 border border-charcoal/15 bg-white px-3 py-2 text-[10px] font-medium uppercase tracking-[0.2em] text-charcoal">
            Sold out
          </span>
        )}
        {primaryPhoto ? (
          <img
            src={displayedPhoto.url}
            alt={displayedPhoto.alt_text?.trim() || product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.04),transparent_65%)]" />
        )}
        {!primaryPhoto && (
          <div className="absolute inset-0 flex items-center justify-center px-3 text-center">
            <span className="font-gothic text-[clamp(2.6rem,4.5vw,4.4rem)] leading-[0.8] tracking-[0.08em] text-charcoal/80 drop-shadow-[0_1px_0_rgba(255,255,255,0.3)]">
              COMING<br />SOON
            </span>
          </div>
        )}
      </div>
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[10px] font-medium uppercase tracking-[0.28em] text-muted">
            {product.categories?.name ?? ''}
          </p>
          <span className="font-sans text-lg font-semibold text-charcoal">
            From {formatPrice(getLowestEffectivePriceCents(product))}
          </span>
        </div>
        <h2 className="font-sans text-xl font-semibold text-charcoal">{product.name}</h2>
      </div>
    </Link>
  )
}

export default ProductCard
