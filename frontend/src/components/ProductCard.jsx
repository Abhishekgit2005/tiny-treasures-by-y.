import { Link } from 'react-router-dom'
import { money } from '../lib/format'
import { PANEL_COLORS, StickerArt } from './Stickers'

const hash = (s = '') => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
export const panelFor = (product) => hash(product.id || product.slug) % PANEL_COLORS.length

/** Product photo on a pastel panel (the colour is picked from the product, so it stays the same everywhere). */
export function Frame({ product, className = '', ratio = 'aspect-[4/5]' }) {
  const img = product.images?.[0]?.url
  const alt = product.images?.[1]?.url
  const i = panelFor(product)
  return (
    <div className={`group relative overflow-hidden ${PANEL_COLORS[i]} ${ratio} ${className}`}>
      {img ? (
        <>
          <img src={img} alt={product.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          {alt && <img src={alt} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100" />}
        </>
      ) : (
        <div className="absolute inset-0"><StickerArt index={i} /></div>
      )}
      {product.availability === 'out_of_stock' && (
        <span className="absolute left-3 top-3 -rotate-3 rounded-full border-2 border-ink bg-tomato px-3 py-0.5 text-xs font-extrabold text-white shadow-pop-sm">Sold out</span>
      )}
    </div>
  )
}

export function ProductCard({ product }) {
  const from = product.variants.length ? Math.min(0, ...product.variants.map((v) => v.price_adjustment)) : 0
  return (
    <Link to={`/shop/${product.slug}`} className="card group flex h-full flex-col hover:-translate-y-1">
      <div className="border-b-2 border-ink"><Frame product={product} /></div>
      <div className="flex flex-1 flex-col gap-2 p-3.5 sm:p-4">
        <h3 className="text-lg leading-tight sm:text-xl">{product.name}</h3>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="chip bg-ivory">{product.category?.name || 'Handmade'}</span>
          <span className="flex items-baseline gap-2 text-sm">
            {product.compare_at_price && <s className="text-cocoa-300">{money(product.compare_at_price)}</s>}
            <span className="font-extrabold text-ink">{product.variants.length ? 'From ' : ''}{money(product.price + from)}</span>
          </span>
        </div>
        {product.availability === 'low_stock' && <p className="font-hand text-lg leading-none text-tomato">Only {product.stock} left!</p>}
      </div>
    </Link>
  )
}
