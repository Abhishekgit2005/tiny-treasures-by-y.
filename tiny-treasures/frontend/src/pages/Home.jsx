import { motion } from 'framer-motion'
import { ArrowRight, ArrowUpRight, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Frame, ProductCard } from '../components/ProductCard'
import { Asterisk, Bubble, Butterfly, Daisy, Sparkle, Tulip } from '../components/Stickers'
import { Empty, ErrorNote, Spinner, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { useTitle } from '../lib/useTitle'
import { LOGO_BADGE } from '../lib/brand'

/** Three tilted cards, like a stack of notebooks. Real products when there are some, sticker art until then. */
function HeroStack({ items }) {
  const slots = [
    { cls: 'left-[2%] top-[10%] w-[52%] -rotate-[9deg] z-10', fill: 'bg-sage-200', Art: Tulip },
    { cls: 'left-[34%] top-[2%] w-[52%] rotate-[7deg] z-20', fill: 'bg-gold-200', Art: Butterfly },
    { cls: 'left-[16%] top-[26%] w-[56%] -rotate-[2deg] z-30', fill: 'bg-blush-100', Art: Daisy },
  ]
  return (
    <div className="mx-auto w-full max-w-[520px]"><div className="relative aspect-[5/5] w-full">
      {slots.map(({ cls, fill, Art }, i) => {
        const p = items[i]
        const body = p ? <Frame product={p} ratio="aspect-[4/5]" /> : <div className={`flex aspect-[4/5] items-center justify-center ${fill}`}><Art className="h-3/5 w-3/5" /></div>
        const card = <div className="overflow-hidden rounded-2xl border-2 border-ink bg-ivory-50 shadow-lift">{body}</div>
        return (
          <motion.div key={i} className={`absolute ${cls}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.12, duration: 0.5 }}>
            {p ? <Link to={`/shop/${p.slug}`} aria-label={p.name} className="block">{card}</Link> : card}
          </motion.div>
        )
      })}
      <Asterisk className="absolute left-[2%] top-[1%] z-40 h-12 w-12 -rotate-6" />
      <Bubble className="absolute right-[0%] top-[0%] z-40 w-[34%] rotate-6">Handmade!</Bubble>
      <Sparkle className="absolute bottom-[10%] right-[2%] z-40 h-12 w-12" fill="#5AA9E6" />
      </div>
      <p className="mt-4 text-center"><span className="inline-block rounded-full border-2 border-ink bg-ivory-50 px-4 py-1.5 font-hand text-xl font-bold text-ink shadow-pop-sm sm:text-2xl">your next little treasure</span></p>
    </div>
  )
}

function Heading({ children, note }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
      <h2 className="text-4xl sm:text-5xl">{children}<span className="text-tomato">.</span></h2>
      {note && <p className="note max-w-[16rem] sm:text-right">{note}</p>}
    </div>
  )
}

function Shelf({ title, note, products, to }) {
  if (!products?.length) return null
  return (
    <section className="container-x pt-16 sm:pt-20">
      <Heading note={note}>{title}</Heading>
      <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
        {products.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
      <div className="mt-8 flex justify-center"><Link to={to} className="btn-ghost">See everything <ArrowRight className="h-4 w-4" /></Link></div>
    </section>
  )
}

export default function Home() {
  useTitle('')
  const { store } = useApp()
  const recent = useLoad(() => api.get('/products/recent', { limit: 8 }))
  const featured = useLoad(() => api.get('/products/featured', { limit: 4 }))
  const cats = useLoad(() => api.get('/categories'))
  const hero = useLoad(() => api.get('/products/hero'))
  const heroItems = (hero.data?.length ? hero.data : featured.data?.length ? featured.data : recent.data) || []
  const featuredIds = new Set((featured.data || []).map((p) => p.id))
  const fresh = (recent.data || []).filter((p) => !featuredIds.has(p.id)).slice(0, 4)
  const empty = !recent.loading && !recent.error && (recent.data || []).length === 0
  const tagline = 'Small, cute, artistic things made by hand from raw materials and humble scraps. Most pieces can be customised with a name, your favourite colours, or your own idea.'

  return (
    <>
      <section className="container-x grid items-center gap-10 py-10 sm:py-16 lg:grid-cols-[1fr_1fr] lg:gap-8">
        <div>
          <p className="eyebrow"><Daisy className="h-5 w-5" /> Art, decor and DIY, handmade with love</p>
          <h1 className="mt-5 text-[3.2rem] sm:text-7xl">
            Small things,<br />made by{' '}
            <span className="mt-2 inline-block -rotate-1 rounded-full border-2 border-ink bg-sage-400 px-5 pb-1.5 shadow-lift">hand.</span>
          </h1>
          <p className="mt-7 max-w-md text-lg font-semibold leading-relaxed text-cocoa-500">{tagline}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link to="/shop" className="btn-primary">Shop the pieces <ArrowUpRight className="h-4 w-4" /></Link>
            <Link to="/custom" className="btn-ghost">Order a custom piece</Link>
          </div>
          <p className="mt-7 flex items-center gap-2.5 font-hand text-2xl text-cocoa-500"><Asterisk className="h-6 w-6" /> Made from scraps. Made with heart.</p>
        </div>
        <HeroStack items={heroItems} />
      </section>

      <section className="band bg-gold">
        <div className="container-x flex flex-col items-start justify-between gap-5 py-7 sm:flex-row sm:items-center">
          <div>
            <p className="eyebrow"><Sparkle className="h-5 w-5" fill="#D12A3C" /> Your idea, our hands</p>
            <h2 className="mt-1 text-3xl sm:text-4xl">Want something one of a kind? Order a custom piece.</h2>
          </div>
          <Link to="/custom" className="btn bg-ink text-ivory">Start a custom order <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </section>

      {(recent.loading || featured.loading) && <div className="flex justify-center py-24"><Spinner className="h-8 w-8" /></div>}
      {recent.error && <div className="container-x pt-16"><ErrorNote>{recent.error}</ErrorNote></div>}
      {empty && <Empty title="The shelves are being filled">New handmade pieces are on their way. Please check back soon.</Empty>}

      <section className="container-x pt-16 sm:pt-20">
        <div className="checker grid gap-6 rounded-3xl border-2 border-ink p-6 shadow-lift sm:grid-cols-3 sm:p-8">
          {[
            ['Pick from the shop', 'Ready-priced paintings, mirrors, bags, clay pieces and magnets. Choose a size and order.', '/shop', 'Browse the shop'],
            ['Design your own', 'Tell us the item, size, colours or a name. We send you a price, you accept, then pay by UPI.', '/custom', 'Custom orders'],
            ['See what we make', 'Our catalog shows the kinds of pieces we can make for you. View it online or download it.', '/catalog', 'View the catalog'],
          ].map(([t, d, to, cta]) => (
            <div key={t} className="rounded-2xl border-2 border-ink bg-ivory-50 p-5 shadow-pop-sm">
              <h3 className="text-2xl">{t}</h3>
              <p className="mt-2 text-[15px] font-semibold leading-relaxed text-cocoa-500">{d}</p>
              <Link to={to} className="link mt-4 inline-block">{cta}</Link>
            </div>
          ))}
        </div>
      </section>

      <Shelf title="Pick a favourite" note="The pieces we keep coming back to." products={featured.data} to="/shop?featured=true" />
      <Shelf title="Just finished" note="Fresh from the table, ready to find a home." products={fresh.length ? fresh : (featured.data?.length ? [] : recent.data?.slice(0, 4))} to="/shop" />

      {cats.data?.length > 0 && (
        <section className="band mt-16 bg-sage-400 sm:mt-24">
          <div className="container-x py-14 sm:py-16">
            <Heading note="Find your corner of the shelf.">Shop by kind</Heading>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cats.data.map((c, i) => (
                <li key={c.id}>
                  <Link to={`/shop?category=${c.slug}`} className="card flex items-center justify-between gap-4 px-5 py-4 hover:-translate-y-1">
                    <span className="font-display text-2xl leading-tight sm:text-3xl">{c.name}</span>
                    <span className={`chip shrink-0 ${['bg-blush-100', 'bg-gold-200', 'bg-sky-100'][i % 3]}`}>{c.product_count} {c.product_count === 1 ? 'piece' : 'pieces'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="container-x grid items-center gap-10 py-16 sm:py-24 md:grid-cols-[auto_1fr]">
        <div className="mx-auto -rotate-3 rounded-3xl border-2 border-ink bg-blush-100 p-6 shadow-lift">
          <img src={LOGO_BADGE} alt="" className="h-32 w-32 object-contain sm:h-40 sm:w-40" />
        </div>
        <div className="max-w-2xl">
          <h2 className="text-4xl sm:text-5xl">Made from scraps. Made with heart<span className="text-tomato">.</span></h2>
          <p className="mt-4 text-lg font-semibold leading-relaxed text-cocoa-500">{store?.description}</p>
          <Link to="/about" className="link mt-5 inline-block text-lg">Read our story</Link>
        </div>
      </section>

      <section className="band bg-sky">
        <div className="container-x flex flex-col items-start justify-between gap-6 py-12 sm:flex-row sm:items-center">
          <div>
            <p className="eyebrow">Your next treasure is waiting</p>
            <h2 className="mt-2 text-4xl sm:text-5xl">Ready when you are.</h2>
            <p className="mt-2 font-semibold">We ship across India.</p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/shop" className="btn-primary">Browse the shop <ArrowUpRight className="h-4 w-4" /></Link>
            {store?.contact_email && <a href={`mailto:${store.contact_email}`} className="inline-flex items-center gap-2 font-bold underline decoration-2 underline-offset-4"><Mail className="h-4 w-4" /> {store.contact_email}</a>}
          </div>
        </div>
      </section>
    </>
  )
}
