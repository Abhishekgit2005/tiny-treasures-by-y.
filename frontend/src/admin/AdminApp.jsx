import { BarChart3, Boxes, ClipboardList, ExternalLink, FolderTree, KeyRound, LayoutGrid, LogOut, Menu, Package, Settings, Sparkles, Users, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Toasts } from '../components/ui'
import { useApp } from '../context/AppContext'
import AccountPage from './AccountPage'
import Categories from './Categories'
import CustomOrders from './CustomOrders'
import Customers from './Customers'
import Dashboard from './Dashboard'
import Inventory from './Inventory'
import Orders from './Orders'
import Products from './Products'
import SettingsPage from './SettingsPage'
import { LOGO_FULL, LOGO_BADGE } from '../lib/brand'

const LINKS = [
  ['/admin', 'Overview', BarChart3, true], ['/admin/orders', 'Orders', ClipboardList], ['/admin/custom', 'Custom orders', Sparkles], ['/admin/products', 'Products', Package],
  ['/admin/categories', 'Categories', FolderTree], ['/admin/inventory', 'Inventory', Boxes], ['/admin/customers', 'Customers', Users], ['/admin/settings', 'Store settings', Settings],
  ['/admin/account', 'Sign-in details', KeyRound],
]

export default function AdminApp() {
  const { user, logout, store } = useApp()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => { setOpen(false); document.title = `Dashboard | ${store?.business_name || 'Tiny Treasures by Y'}` }, [loc.pathname, store])

  const side = (
    <div className="flex h-full flex-col bg-cocoa-900 text-ivory">
      <div className="border-b-2 border-ivory/20 p-4"><div className="rounded-2xl border-2 border-ink bg-ivory p-3"><img src={LOGO_FULL} alt="Tiny Treasures by Y" className="mx-auto h-28" /></div></div>
      <nav className="flex-1 space-y-1 p-3" aria-label="Dashboard">
        {LINKS.map(([to, label, Icon, end]) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-bold transition-colors ${isActive ? 'bg-gold text-ink' : 'text-ivory/80 hover:bg-ivory/10 hover:text-ivory'}`}><Icon className="h-4 w-4" /> {label}</NavLink>
        ))}
      </nav>
      <div className="space-y-1 border-t-2 border-ivory/20 p-3 text-[15px]">
        <a href={import.meta.env.VITE_DEMO ? '#/' : '/'} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-3 py-2.5 text-ivory/75 hover:text-ivory"><ExternalLink className="h-4 w-4" /> View the shop</a>
        <button onClick={async () => { await logout(); nav('/admin/login') }} className="flex w-full items-center gap-3 px-3 py-2.5 text-ivory/75 hover:text-ivory"><LogOut className="h-4 w-4" /> Sign out</button>
        <p className="truncate px-3 pt-2 text-xs text-ivory/40">{user?.email}</p>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-ivory-200/50 lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="sticky top-0 hidden h-screen lg:block">{side}</aside>
      <div className="flex items-center justify-between border-b-2 border-ink bg-ivory px-4 py-2 lg:hidden">
        <img src={LOGO_BADGE} alt="Tiny Treasures by Y" className="h-10" />
        <button onClick={() => setOpen(true)} aria-label="Open menu" className="p-2"><Menu className="h-6 w-6" /></button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex lg:hidden"><div className="absolute inset-0 bg-cocoa-900/50" onClick={() => setOpen(false)} /><div className="relative w-72 max-w-[85%]">{side}<button className="absolute right-2 top-2 p-2 text-ivory" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button></div></div>
      )}
      <main className="min-w-0 p-4 sm:p-8">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<Orders />} />
          <Route path="custom" element={<CustomOrders />} />
          <Route path="products" element={<Products />} />
          <Route path="categories" element={<Categories />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="customers" element={<Customers />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="account" element={<AccountPage />} />
        </Routes>
      </main>
      <Toasts />
    </div>
  )
}
