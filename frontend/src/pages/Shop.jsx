import { motion } from 'framer-motion'
import { Minus, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Frame, ProductCard } from '../components/ProductCard'
import { Availability, Empty, ErrorNote, PageLoader, Pagination, Spinner, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { money, toPaise } from '../lib/format'
import { useTitle } from '../lib/useTitle'

const SORTS = [['newest', 'Newest first'], ['price_asc', 'Price, low to high'], ['price_desc', 'Price, high to low'], ['name', 'Name, A to Z']]

export function Shop() {
  useTitle('Shop')
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') || ''
  const category = sp.get('category') || ''
  const sort = sp.get('sort') || 'newest'
  const inStock = sp.get('in_stock') === 'true'
  const featured = sp.get('featured') === 'true'
  const minP = sp.get('min') || ''
  const maxP = sp.get('max') || ''
  const page = Number(sp.get('page') || 1)
  const [search, setSearch] = useState(q)
  const [showFilters, setShowFilters] = useState(false)

  const set = (patch) => {
    const next = new URLSearchParams(sp)
    Object.entries({ page: undefined, ...patch }).forEach(([k, v]) => (v === undefined || v === '' || v === false ? next.delete(k) : next.set(k, v)))
    setSp(next)
  }
  useEffect(() => { const t = setTimeout(() => search !== q && set({ q: search.trim() }), 350); return () => clearTimeout(t) }, [search]) // eslint-disable-line
  useEffect(() => { setSearch(q) }, [q])

  const cats = useLoad(() => api.get('/categories'))
  const list = useLoad(() => api.get('/products', {
    q, category, sort, page, page_size: 12, in_stock: inStock || undefined, featured: featured || undefined,
    min_price: minP ? toPaise(minP) : undefined, max_price: maxP ? toPaise(maxP) : undefined,
  }), [q, category, sort, page, inStock, featured, minP, maxP])

  const active = [category && 'category', inStock && 'stock', featured && 'featured', minP && 'min', maxP && 'max'].filter(Boolean).length
  const filters = (
    <div className="space-y-8">
      <div>
        <h3 className="text-2xl">Kind</h3>
        <ul className="mt-3 space-y-1.5 text-[15px]">
          <li><button className={`py-1 ${!category ? 'font-extrabold text-ink underline decoration-tomato decoration-2 underline-offset-4' : 'font-bold text-cocoa-500 hover:text-ink'}`} onClick={() => set({ category: '' })}>Everything</button></li>
          {cats.data?.map((c) => (
            <li key={c.id}><button className={`py-1 ${category === c.slug ? 'font-extrabold text-ink underline decoration-tomato decoration-2 underline-offset-4' : 'font-bold text-cocoa-500 hover:text-ink'}`} onClick={() => set({ category: c.slug })}>{c.name} <span className="text-cocoa-300">({c.product_count})</span></button></li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="text-2xl">Price in rupees</h3>
        <div className="mt-3 flex items-center gap-2">
          <input aria-label="Minimum price" inputMode="numeric" className="input" placeholder="Min" defaultValue={minP} key={`min${minP}`} onBlur={(e) => e.target.value !== minP && set({ min: e.target.value.replace(/\D/g, '') })} />
          <span className="text-cocoa-300">to</span>
          <input aria-label="Maximum price" inputMode="numeric" className="input" placeholder="Max" defaultValue={maxP} key={`max${maxP}`} onBlur={(e) => e.target.value !== maxP && set({ max: e.target.value.replace(/\D/g, '') })} />
        </div>
      </div>
      <div className="space-y-3 text-[15px]">
        <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-[#D93A22]" checked={inStock} onChange={(e) => set({ in_stock: e.target.checked })} /> Only what's in stock</label>
        <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-[#D93A22]" checked={featured} onChange={(e) => set({ featured: e.target.checked })} /> Studio favourites</label>
      </div>
      {active > 0 && <button className="link text-sm" onClick={() => setSp(new URLSearchParams(q ? { q } : {}))}>Clear filters</button>}
    </div>
  )

  return (
    <div className="container-x py-12 sm:py-16">
      <h1 className="text-5xl sm:text-6xl">The shop<span className="text-tomato">.</span></h1>
      <div className="mt-8 flex flex-wrap items-center gap-3 border-y border-ink py-4">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cocoa-300" />
          <input type="search" className="input pl-9" placeholder="Search frames, cards, paintings" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search products" />
        </div>
        <select className="input w-auto" value={sort} onChange={(e) => set({ sort: e.target.value === 'newest' ? '' : e.target.value })} aria-label="Sort products">
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn-ghost btn-sm lg:hidden" onClick={() => setShowFilters(true)}><SlidersHorizontal className="h-4 w-4" /> Filters{active ? ` (${active})` : ''}</button>
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block">{filters}</aside>
        <div>
          {list.error && <ErrorNote>{list.error}</ErrorNote>}
          {list.loading && !list.data && <div className="flex justify-center py-20"><Spinner className="h-8 w-8" /></div>}
          {list.data && (
            <>
              <p className="mb-6 text-sm text-cocoa-300" aria-live="polite">{list.data.total} {list.data.total === 1 ? 'piece' : 'pieces'}</p>
              {list.data.items.length === 0 ? (
                <Empty title="Nothing matches yet" action={<button className="btn-ghost btn-sm" onClick={() => setSp(new URLSearchParams())}>Clear search and filters</button>}>Try a different word or remove a filter.</Empty>
              ) : (
                <div className={`grid grid-cols-2 gap-4 transition-opacity sm:gap-6 xl:grid-cols-3 ${list.loading ? 'opacity-50' : ''}`}>
                  {list.data.items.map((p) => <ProductCard key={p.id} product={p} />)}
                </div>
              )}
              <Pagination page={list.data.page} pages={list.data.pages} onPage={(n) => { set({ page: n }); window.scrollTo(0, 0) }} />
            </>
          )}
        </div>
      </div>

      {showFilters && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="absolute inset-0 bg-cocoa-900/50" onClick={() => setShowFilters(false)} />
          <motion.div initial={{ x: '-100%' }} animate={{ x: 0 }} className="relative w-[85%] max-w-sm overflow-y-auto bg-ivory p-6">
            <button className="absolute right-4 top-4 p-1" onClick={() => setShowFilters(false)} aria-label="Close filters"><X className="h-5 w-5" /></button>
            <div className="mt-6">{filters}</div>
            <button className="btn-primary mt-8 w-full" onClick={() => setShowFilters(false)}>Show {list.data?.total ?? ''} pieces</button>
          </motion.div>
        </div>
      )}
    </div>
  )
}

export function ProductPage() {
  const { slug } = useParams()
  const { user, addToCart, toast, store } = useApp()
  const nav = useNavigate()
  const loc = useLocation()
  const { data: p, loading, error } = useLoad(() => api.get(`/products/${slug}`), [slug])
  const [variant, setVariant] = useState('')
  const [qty, setQty] = useState(1)
  const [img, setImg] = useState(0)
  const [busy, setBusy] = useState(false)
  useTitle(p?.name)
  useEffect(() => { setVariant(''); setQty(1); setImg(0) }, [slug])

  if (loading) return <PageLoader />
  if (error || !p) return <div className="container-x py-20"><Empty title="We couldn't find that piece" action={<Link to="/shop" className="btn-primary">Back to the shop</Link>}>It may have found a home already.</Empty></div>

  const v = p.variants.find((x) => x.id === variant)
  const price = p.price + (v?.price_adjustment || 0)
  const soldOut = p.stock <= 0
  const maxQty = Math.max(1, Math.min(p.stock, 99))

  const add = async () => {
    if (!user) return nav('/login', { state: { from: loc.pathname } })
    if (user.role !== 'customer') return toast('Sign in with a customer account to shop.', 'err')
    if (p.variants.length && !variant) return toast('Please choose an option first.', 'err')
    setBusy(true)
    try { await addToCart(p.id, variant, qty); toast('Added to your cart.') }
    catch (e) { toast(e.message, 'err') }
    finally { setBusy(false) }
  }

  return (
    <div className="container-x py-10 sm:py-14">
      <nav className="mb-8 font-hand text-xl font-bold text-cocoa-500" aria-label="Breadcrumb">
        <Link to="/shop" className="hover:text-tomato">Shop</Link>
        {p.category && <> / <Link to={`/shop?category=${p.category.slug}`} className="hover:text-tomato">{p.category.name}</Link></>}
      </nav>
      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
        <div className="grid gap-4 sm:grid-cols-[88px_1fr]">
          {p.images.length > 1 && (
            <div className="order-2 flex gap-3 sm:order-1 sm:flex-col">
              {p.images.map((im, i) => (
                <button key={im.public_id} onClick={() => setImg(i)} aria-label={`View photo ${i + 1}`}
                  className={`h-20 w-16 shrink-0 overflow-hidden rounded-xl border-2 border-ink sm:h-24 sm:w-full ${i === img ? 'shadow-pop-sm' : 'opacity-60 hover:opacity-100'}`}>
                  <img src={im.url} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="order-1 sm:order-2">
            <div className="card"><Frame product={{ ...p, images: p.images.length ? [p.images[img]] : [] }} ratio="aspect-[4/5]" /></div>
          </div>
        </div>

        <div className="lg:pt-6">
          <h1 className="text-4xl leading-tight sm:text-5xl">{p.name}</h1>
          <div className="mt-4 flex items-baseline gap-3">
            <span className="font-display text-4xl">{money(price)}</span>
            {p.compare_at_price && <s className="text-lg text-cocoa-300">{money(p.compare_at_price + (v?.price_adjustment || 0))}</s>}
          </div>
          <p className="mt-1 text-sm text-cocoa-300">Delivery is worked out at checkout.</p>
          <div className="mt-5"><Availability value={p.availability} /></div>

          {p.variants.length > 0 && (
            <fieldset className="mt-7">
              <legend className="label">Choose an option</legend>
              <div className="flex flex-wrap gap-2.5">
                {p.variants.map((x) => (
                  <button key={x.id} type="button" onClick={() => setVariant(x.id)} aria-pressed={variant === x.id}
                    className={`rounded-full border-2 border-ink px-4 py-2 text-[15px] font-extrabold transition-all ${variant === x.id ? 'bg-ink text-ivory shadow-none' : 'bg-ivory-50 shadow-pop-sm hover:bg-gold-200'}`}>
                    {x.name}{x.price_adjustment ? <span className="ml-2 opacity-70">{x.price_adjustment > 0 ? '+' : '-'}{money(Math.abs(x.price_adjustment))}</span> : null}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <div className="flex items-center rounded-full border-2 border-ink bg-ivory-50 shadow-pop-sm" role="group" aria-label="Quantity">
              <button className="rounded-full p-3 hover:bg-gold-200 disabled:opacity-40" disabled={qty <= 1 || soldOut} onClick={() => setQty(qty - 1)} aria-label="Fewer"><Minus className="h-4 w-4" /></button>
              <span className="w-10 text-center font-extrabold" aria-live="polite">{qty}</span>
              <button className="rounded-full p-3 hover:bg-gold-200 disabled:opacity-40" disabled={qty >= maxQty || soldOut} onClick={() => setQty(qty + 1)} aria-label="More"><Plus className="h-4 w-4" /></button>
            </div>
            <button className="btn-primary min-w-[200px] flex-1 sm:flex-none" disabled={soldOut || busy} onClick={add}>
              {busy ? <Spinner className="h-5 w-5 !text-ivory" /> : soldOut ? 'Sold out' : 'Add to cart'}
            </button>
          </div>

          {p.description && (
            <div className="keyline mt-10 pt-6">
              <h2 className="text-2xl">About this piece</h2>
              <p className="mt-3 max-w-prose whitespace-pre-line leading-relaxed text-cocoa-500">{p.description}</p>
            </div>
          )}
          <dl className="keyline mt-8 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 pt-6 text-sm">
            {p.category && <><dt className="text-cocoa-300">Kind</dt><dd>{p.category.name}</dd></>}
            {p.sku && <><dt className="text-cocoa-300">Reference</dt><dd>{p.sku}</dd></>}
            <dt className="text-cocoa-300">Payment</dt><dd>Online by UPI</dd>
            <dt className="text-cocoa-300">Custom</dt><dd>Want it in your colours or with a name? <Link to="/custom" className="link">Order a custom piece</Link></dd>
            {p.tags.length > 0 && <><dt className="text-cocoa-300">Details</dt><dd>{p.tags.join(', ')}</dd></>}
          </dl>
        </div>
      </div>
    </div>
  )
}
