import { AnimatePresence, motion } from 'framer-motion'
import { Mail, MapPin, Menu, Phone, ShoppingBag, User, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { Logo, ResponsiveLogo } from './Logo'
import { Toasts } from './ui'

const NAV = [{ to: '/shop', label: 'Shop' }, { to: '/custom', label: 'Custom orders' }, { to: '/catalog', label: 'Catalog' }, { to: '/about', label: 'Our story' }]

function Navbar() {
  const { user, cart, logout } = useApp()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const nav = useNavigate()
  useEffect(() => { setOpen(false) }, [loc.pathname])

  const link = ({ isActive }) => `relative px-1 py-1 font-hand text-[22px] font-bold tracking-[0.12em] transition-colors hover:text-tomato ${isActive ? 'text-ink underline decoration-tomato decoration-[3px] underline-offset-[6px]' : 'text-cocoa-500'}`
  const round = 'relative flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-gold shadow-pop-sm transition-all hover:-translate-y-0.5 hover:shadow-pop active:translate-x-[3px] active:translate-y-[3px] active:shadow-none'

  return (
    <header className="sticky top-0 z-40 border-b-2 border-ink bg-ivory/95 backdrop-blur">
      <div className="container-x flex h-[76px] items-center justify-between gap-6 sm:h-[84px]">
        <ResponsiveLogo />
        <nav className="hidden items-center gap-6 lg:gap-9 md:flex" aria-label="Main">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} className={link}>{n.label}</NavLink>)}
        </nav>
        <div className="flex items-center gap-2.5 sm:gap-3">
          {user?.role === 'admin' ? (
            <Link to="/admin" className="btn-ghost btn-sm">Open dashboard</Link>
          ) : user ? (
            <Link to="/account" className="flex items-center gap-2 font-hand text-xl font-bold tracking-wider text-ink hover:text-tomato" aria-label="My account"><span className="hidden lg:inline">{user.name.split(' ')[0]}</span><span className={`${round} bg-ivory-50`}><User className="h-[18px] w-[18px]" /></span></Link>
          ) : (
            <Link to="/login" className="hidden px-2 font-hand text-[22px] font-bold tracking-[0.12em] text-cocoa-500 hover:text-tomato sm:block">Sign in</Link>
          )}
          {user?.role !== 'admin' && (
            <Link to="/cart" className={round} aria-label={`Cart, ${cart.item_count} items`}>
              <ShoppingBag className="h-[18px] w-[18px]" />
              {cart.item_count > 0 && <span className="absolute -right-2 -top-2 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-ink bg-tomato px-1 text-[11px] font-extrabold text-white">{cart.item_count}</span>}
            </Link>
          )}
          {user && <button onClick={async () => { await logout(); nav('/') }} className="hidden font-hand text-xl font-bold tracking-wider text-cocoa-500 hover:text-tomato lg:block">Sign out</button>}
          <button className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-ivory-50 md:hidden" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t-2 border-ink bg-ivory md:hidden" aria-label="Mobile">
            <div className="container-x flex flex-col gap-1 py-4">
              {NAV.map((n) => <NavLink key={n.to} to={n.to} className="py-2 font-display text-3xl">{n.label}</NavLink>)}
              {user ? (
                <>
                  <Link to={user.role === 'admin' ? '/admin' : '/account'} className="py-2 font-display text-3xl">{user.role === 'admin' ? 'Dashboard' : 'My account'}</Link>
                  <button className="py-2 text-left font-display text-3xl text-cocoa-500" onClick={async () => { await logout(); nav('/') }}>Sign out</button>
                </>
              ) : (
                <>
                  <Link to="/login" className="py-2 font-display text-3xl">Sign in</Link>
                  <Link to="/register" className="py-2 font-display text-3xl">Create account</Link>
                </>
              )}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}

function Footer() {
  const { store, user } = useApp()
  const s = store?.social_links || {}
  const socials = [
    [s.instagram, 'Instagram'], [s.facebook, 'Facebook'], [s.pinterest, 'Pinterest'], [s.youtube, 'YouTube'], [s.whatsapp && `https://wa.me/${String(s.whatsapp).replace(/\D/g, '')}`, 'WhatsApp'],
  ].filter(([url]) => url)
  const hov = 'font-bold hover:text-tomato'
  return (
    <footer className="border-t-2 border-ink bg-ivory">
      <div className="container-x grid gap-12 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-sm">
          <Logo variant="stacked" className="h-40" />
          <p className="mt-5 text-[15px] font-semibold leading-relaxed text-cocoa-500">{store?.description}</p>
        </div>
        <div>
          <h3 className="text-2xl">Visit</h3>
          <ul className="mt-4 space-y-2.5 text-[15px]">
            <li><Link to="/shop" className={hov}>All pieces</Link></li>
            <li><Link to="/custom" className={hov}>Custom orders and price list</Link></li>
            <li><Link to="/catalog" className={hov}>Catalog</Link></li>
            <li><Link to="/about" className={hov}>Our story</Link></li>
            <li><Link to={user ? '/account' : '/login'} className={hov}>{user ? 'My account and orders' : 'Sign in'}</Link></li>
            <li><Link to="/cart" className={hov}>Cart</Link></li>
            <li><Link to="/admin/login" className={hov}>Owner sign in</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-2xl">Say hello</h3>
          <ul className="mt-4 space-y-2.5 text-[15px] font-semibold">
            {store?.contact_email && <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-tomato" /><a className="hover:text-tomato" href={`mailto:${store.contact_email}`}>{store.contact_email}</a></li>}
            {store?.contact_phone && <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-tomato" /><a className="hover:text-tomato" href={s.whatsapp ? `https://wa.me/${String(s.whatsapp).replace(/\D/g, '')}` : `tel:${store.contact_phone}`} target="_blank" rel="noreferrer">{store.contact_phone} (WhatsApp)</a></li>}
            {store?.address && <li className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-tomato" />{store.address}</li>}
            {!store?.contact_email && !store?.contact_phone && !store?.address && <li className="text-cocoa-300">Contact details will appear here.</li>}
          </ul>
          {socials.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
              {socials.map(([url, name]) => <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="link text-[15px]">{name}</a>)}
            </div>
          )}
        </div>
      </div>
      <div className="border-t-2 border-ink bg-ivory-200 py-4 text-center font-hand text-xl text-cocoa-500">
        © {new Date().getFullYear()} {store?.business_name || 'Tiny Treasures by Y'}. Made from scraps. Made with heart.
      </div>
    </footer>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ivory focus:p-3">Skip to content</a>
      <Navbar />
      <main id="main" className="flex-1"><Outlet /></main>
      <Footer />
      <Toasts />
    </div>
  )
}
