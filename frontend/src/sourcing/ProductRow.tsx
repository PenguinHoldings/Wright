/**
 * ProductRow — a horizontally scrolling strip of product cards. Shared by the item panel,
 * the material picker's shop section, and the bill so the buyable look is identical
 * everywhere. Each card opens its retailer in a new tab (`noopener`).
 */
import type { ProductMatch } from './client'

export default function ProductRow({ items }: { items: ProductMatch[] }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {items.map((p, i) => (
        <ProductCard key={`${p.url}-${i}`} product={p} />
      ))}
    </div>
  )
}

function ProductCard({ product }: { product: ProductMatch }) {
  return (
    <a
      href={product.url}
      target="_blank"
      rel="noopener noreferrer"
      title={product.title}
      className="group block w-[108px] shrink-0 overflow-hidden rounded-lg border border-hairline bg-panel transition-colors hover:border-line"
    >
      <div className="relative h-[80px] w-full overflow-hidden bg-inset">
        {product.image ? (
          <img
            src={product.image}
            alt={product.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            onError={(e) => { (e.currentTarget.style.visibility = 'hidden') }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[10px] text-mute">no image</div>
        )}
        {product.price && (
          <span className="absolute bottom-1 left-1 rounded bg-ink/85 px-1.5 py-0.5 font-data text-[10px] text-white">
            {product.price}
          </span>
        )}
      </div>
      <div className="px-1.5 py-1.5">
        <div className="truncate text-[10.5px] leading-tight text-ink">{product.title}</div>
        <div className="mt-0.5 truncate text-[9.5px] text-mute">{product.retailer}</div>
      </div>
    </a>
  )
}
