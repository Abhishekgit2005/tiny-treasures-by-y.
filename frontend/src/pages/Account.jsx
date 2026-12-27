import { Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AddressForm, AddressText } from '../components/Address'
import { OrderLines, Tracker } from '../components/Tracker'
import { Empty, ErrorNote, Field, Modal, PageLoader, PaymentChip, Pagination, Spinner, StatusChip, useLoad } from '../components/ui'
import { PasswordInput } from './Auth'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { dateOnly, dateTime, money } from '../lib/format'
import { useTitle } from '../lib/useTitle'
import { CustomList } from './Custom'
import PayPanel from '../components/PayPanel'
import { LOGO_BADGE } from '../lib/brand'

const TABS = [['orders', 'Orders'], ['custom', 'Custom orders'], ['addresses', 'Addresses'], ['profile', 'Profile and password']]

function Orders() {
  const [page, setPage] = useState(1)
  const { data, loading, error } = useLoad(() => api.get('/orders', { page, page_size: 8 }), [page])
  if (loading && !data) return <PageLoader />
  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!data.items.length) return <Empty title="No orders yet" action={<Link to="/shop" className="btn-primary">Browse the shop</Link>}>When you place an order, you can follow it here.</Empty>
  return (
    <>
      <ul className="divide-y divide-ink/15 border-y border-ink">
        {data.items.map((o) => (
          <li key={o.id}>
            <Link to={`/orders/${o.id}`} className="grid gap-2 py-5 transition-colors hover:bg-ivory-200/50 sm:grid-cols-[1.3fr_1fr_auto_auto] sm:items-center sm:gap-6 sm:px-3">
              <div><p className="font-display text-2xl">{o.order_number}</p><p className="text-sm text-cocoa-300">{dateOnly(o.created_at)} · {o.item_count} {o.item_count === 1 ? 'item' : 'items'}</p></div>
              <div className="flex gap-2"><StatusChip status={o.status} /><PaymentChip status={o.payment_status} /></div>
              <p className="font-medium sm:text-right">{money(o.total)}</p>
              <span className="link hidden text-sm sm:inline">Track</span>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} pages={data.pages} onPage={setPage} />
    </>
  )
}

function Addresses() {
  const { user, setUser, toast } = useApp()
  const [edit, setEdit] = useState(null)
  const refresh = async () => setUser(await api.get('/auth/me'))
  const remove = async (a) => {
    if (!window.confirm(`Remove the address "${a.label}"?`)) return
    try { await api.del(`/account/addresses/${a.id}`); await refresh(); toast('Address removed.') } catch (e) { toast(e.message, 'err') }
  }
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {user.addresses.map((a) => (
          <div key={a.id} className="panel p-5">
            <div className="mb-2 flex items-center justify-between"><span className="font-medium">{a.label}</span>{a.is_default && <span className="chip bg-gold text-ink"><Star className="mr-1 h-3 w-3" /> Default</span>}</div>
            <AddressText a={a} />
            <div className="mt-4 flex gap-4 text-sm">
              <button className="flex items-center gap-1.5 text-cocoa-500 hover:text-cocoa" onClick={() => setEdit(a)}><Pencil className="h-3.5 w-3.5" /> Edit</button>
              <button className="flex items-center gap-1.5 text-cocoa-500 hover:text-blush-600" onClick={() => remove(a)}><Trash2 className="h-3.5 w-3.5" /> Remove</button>
            </div>
          </div>
        ))}
        <button className="flex min-h-[150px] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink font-bold text-cocoa-500 hover:bg-gold-200 hover:text-ink" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> Add an address</button>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit address' : 'New address'}>
        {edit && <AddressForm address={edit.id ? edit : null} defaults={{ full_name: user.name, phone: user.phone || '' }} onCancel={() => setEdit(null)} onSaved={async () => { await refresh(); setEdit(null); toast('Address saved.') }} />}
      </Modal>
    </>
  )
}

function Profile() {
  const { user, setUser, toast } = useApp()
  const [f, setF] = useState({ name: user.name, phone: user.phone || '' })
  const [pw, setPw] = useState({ current_password: '', new_password: '' })
  const [err, setErr] = useState({ profile: '', pw: '' })
  const [busy, setBusy] = useState('')
  const saveProfile = async (e) => {
    e.preventDefault(); setBusy('profile'); setErr({ ...err, profile: '' })
    try { setUser(await api.patch('/account', { name: f.name, phone: f.phone.trim() || null })); toast('Profile saved.') } catch (x) { setErr({ ...err, profile: x.message }) } finally { setBusy('') }
  }
  const savePw = async (e) => {
    e.preventDefault(); setBusy('pw'); setErr({ ...err, pw: '' })
    try { await api.post('/account/change-password', pw); setPw({ current_password: '', new_password: '' }); toast('Password updated.') } catch (x) { setErr({ ...err, pw: x.message }) } finally { setBusy('') }
  }
  return (
    <div className="grid gap-12 md:grid-cols-2">
      <form onSubmit={saveProfile} className="space-y-5">
        <h2 className="text-3xl">Your details</h2>
        <Field label="Email"><input className="input opacity-60" value={user.email} disabled /></Field>
        <Field label="Full name"><input required minLength={2} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone"><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <ErrorNote>{err.profile}</ErrorNote>
        <button className="btn-primary" disabled={busy === 'profile'}>{busy === 'profile' ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Save details'}</button>
      </form>
      <form onSubmit={savePw} className="space-y-5">
        <h2 className="text-3xl">Change password</h2>
        <Field label="Current password"><PasswordInput required autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
        <Field label="New password" hint="At least 8 characters, with a letter and a number."><PasswordInput required minLength={8} autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
        <ErrorNote>{err.pw}</ErrorNote>
        <button className="btn-primary" disabled={busy === 'pw'}>{busy === 'pw' ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Update password'}</button>
      </form>
    </div>
  )
}

export function AccountPage() {
  useTitle('My account')
  const { user, logout } = useApp()
  const nav = useNavigate()
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('tab') || 'orders'
  return (
    <div className="container-x py-12 sm:py-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-4">
          <img src={LOGO_BADGE} alt="" className="h-16 w-16 object-contain" />
          <div><h1 className="text-4xl sm:text-5xl">Hello, {user.name.split(' ')[0]}</h1><p className="text-cocoa-500">{user.email}</p></div>
        </div>
        <button className="btn-ghost btn-sm" onClick={async () => { await logout(); nav('/') }}>Sign out</button>
      </div>
      <div className="mt-10 flex gap-8 border-b border-ink" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setSp({ tab: k })} className={`-mb-px border-b-[3px] pb-3 text-[15px] font-extrabold ${tab === k ? 'border-tomato text-ink' : 'border-transparent text-cocoa-500 hover:text-ink'}`}>{l}</button>)}
      </div>
      <div className="mt-8">{tab === 'orders' ? <Orders /> : tab === 'custom' ? <CustomList /> : tab === 'addresses' ? <Addresses /> : <Profile />}</div>
    </div>
  )
}

export function OrderPage() {
  const { id } = useParams()
  const { toast, refreshCart } = useApp()
  const { data: o, loading, error, reload } = useLoad(() => api.get(`/orders/${id}`), [id])
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  useTitle(o ? `Order ${o.order_number}` : 'Order')
  if (loading && !o) return <PageLoader />
  if (error || !o) return <div className="container-x py-16"><ErrorNote>{error || 'Order not found'}</ErrorNote></div>

  const cancel = async () => {
    setBusy(true)
    try { await api.post(`/orders/${o.id}/cancel`, { reason: reason.trim() || undefined }); toast('Your order has been cancelled.'); setCancelling(false); reload() }
    catch (e) { toast(e.message, 'err'); setCancelling(false); reload() } finally { setBusy(false) }
  }
  return (
    <div className="container-x py-12 sm:py-16">
      <Link to="/account" className="link text-sm">All orders</Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-5xl">{o.order_number}</h1><p className="mt-1 text-cocoa-500">Placed {dateTime(o.created_at)}</p></div>
        <div className="flex gap-2"><StatusChip status={o.status} /><PaymentChip status={o.payment.status} /></div>
      </div>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_1fr]">
        <section className="panel p-6">
          <h2 className="mb-5 text-3xl">Order tracking</h2>
          <Tracker order={o} />
          {o.can_cancel && <button className="btn-danger btn-sm mt-8" onClick={() => setCancelling(true)}>Cancel this order</button>}
          {!o.can_cancel && !['cancelled', 'delivered'].includes(o.status) && <p className="mt-6 text-sm text-cocoa-500">This order is already being prepared. To change it, please contact the studio.</p>}
        </section>
        <div className="space-y-8">
          <PayPanel order={o} onChange={reload} />
          {o.custom_request_id && <p className="text-sm text-cocoa-500">This order came from a <Link to={`/custom/${o.custom_request_id}`} className="link">custom request</Link>.</p>}
          <section className="panel p-6">
            <h2 className="text-3xl">Items</h2>
            <OrderLines order={o} />
            <dl className="keyline space-y-2 pt-4 text-[15px]">
              {o.items.map((i, k) => <div key={k} className="flex justify-between gap-3 text-sm"><dt className="text-cocoa-500">{i.quantity} × {money(i.unit_price)}</dt><dd>{money(i.line_total)}</dd></div>)}
              <div className="flex justify-between"><dt className="text-cocoa-500">Delivery</dt><dd>{o.delivery_charge ? money(o.delivery_charge) : 'Free'}</dd></div>
              <div className="flex justify-between text-lg font-medium"><dt>Total</dt><dd>{money(o.total)}</dd></div>
            </dl>
          </section>
          <section className="panel p-6"><h2 className="text-3xl">Delivery</h2><div className="mt-3"><AddressText a={o.shipping_address} /></div>{o.customer_note && <p className="keyline mt-4 pt-3 text-sm text-cocoa-500">Your note: {o.customer_note}</p>}</section>
        </div>
      </div>
      <Modal open={cancelling} onClose={() => setCancelling(false)} title="Cancel this order?">
        <p className="text-cocoa-500">The items go back on the shelf. This can't be undone.</p>
        <Field label="Reason (optional)" className="mt-4"><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="mt-6 flex gap-3"><button className="btn-danger" disabled={busy} onClick={cancel}>{busy ? <Spinner className="h-5 w-5" /> : 'Cancel order'}</button><button className="btn-ghost" onClick={() => setCancelling(false)}>Keep order</button></div>
      </Modal>
    </div>
  )
}
