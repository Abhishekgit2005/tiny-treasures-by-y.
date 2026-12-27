import PayPanel from '../components/PayPanel'
import { Check, Minus, Plus, Trash2, Truck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { OrderLines, Tracker } from '../components/Tracker'
import { Empty, ErrorNote, Field, Modal, PageLoader, PaymentChip, Spinner, StatusChip, useLoad } from '../components/ui'
import { AddressForm, AddressText } from '../components/Address'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { dateTime, money } from '../lib/format'
import { useTitle } from '../lib/useTitle'
import { LOGO_FULL, LOGO_BADGE } from '../lib/brand'

export function Summary({ cart, children }) {
  const left = cart.free_delivery_threshold != null && cart.subtotal > 0 && cart.subtotal < cart.free_delivery_threshold ? cart.free_delivery_threshold - cart.subtotal : 0
  return (
    <aside className="panel h-fit p-6 lg:sticky lg:top-28">
      <h2 className="text-3xl">Order summary</h2>
      <dl className="mt-5 space-y-2.5 text-[15px]">
        <div className="flex justify-between"><dt className="text-cocoa-500">Subtotal</dt><dd>{money(cart.subtotal)}</dd></div>
        <div className="flex justify-between"><dt className="text-cocoa-500">Delivery</dt><dd>{cart.delivery_charge ? money(cart.delivery_charge) : 'Free'}</dd></div>
        <div className="keyline flex justify-between pt-3 text-lg font-medium"><dt>Total</dt><dd>{money(cart.total)}</dd></div>
      </dl>
      {left > 0 && <p className="mt-3 flex items-center gap-2 rounded-xl border-2 border-ink bg-sage-100 p-3 text-sm font-bold text-ink"><Truck className="h-4 w-4 shrink-0" /> Add {money(left)} more for free delivery.</p>}
      {children}
    </aside>
  )
}

export function CartPage() {
  useTitle('Your cart')
  const { cart, setQty, removeItem, toast, refreshCart } = useApp()
  const [busy, setBusy] = useState(null)
  useEffect(() => { refreshCart() }, [refreshCart])

  const run = async (id, fn) => {
    setBusy(id)
    try { await fn() } catch (e) { toast(e.message, 'err'); refreshCart() } finally { setBusy(null) }
  }

  if (cart.items.length === 0) return <div className="container-x py-16"><Empty title="Your cart is empty" action={<Link to="/shop" className="btn-primary">Find something lovely</Link>}>Pieces you add will wait for you here.</Empty></div>

  return (
    <div className="container-x py-12 sm:py-16">
      <img src={LOGO_BADGE} alt="Tiny Treasures by Y" className="mb-6 hidden h-10 sm:block" />
      <h1 className="text-5xl sm:text-6xl">Your cart</h1>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_380px]">
        <ul className="divide-y divide-ink/15 border-y border-ink">
          {cart.items.map((i) => (
            <li key={i.id} className={`flex gap-4 py-6 sm:gap-6 ${busy === i.id ? 'opacity-50' : ''}`}>
              <Link to={i.slug ? `/shop/${i.slug}` : '#'} className="arch block h-32 w-24 shrink-0 overflow-hidden bg-blush-100 sm:h-40 sm:w-32">
                {i.image_url && <img src={i.image_url} alt="" className="h-full w-full object-cover" />}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex justify-between gap-3">
                  <div>
                    <h3 className="text-2xl leading-tight">{i.name}</h3>
                    {i.variant_name && <p className="text-sm text-cocoa-500">{i.variant_name}</p>}
                    <p className="mt-1 text-sm text-cocoa-500">{money(i.unit_price)} each</p>
                  </div>
                  <p className="font-medium">{money(i.line_total)}</p>
                </div>
                {i.issue && <p role="alert" className="mt-2 text-sm text-blush-600">{i.issue}. Update the quantity or remove it to continue.</p>}
                <div className="mt-auto flex items-center justify-between pt-4">
                  <div className="flex items-center rounded-full border-2 border-ink bg-ivory-50" role="group" aria-label={`Quantity for ${i.name}`}>
                    <button className="rounded-full p-2.5 hover:bg-gold-200 disabled:opacity-40" disabled={i.quantity <= 1 || busy === i.id} onClick={() => run(i.id, () => setQty(i.id, i.quantity - 1))} aria-label="Fewer"><Minus className="h-4 w-4" /></button>
                    <span className="w-9 text-center text-sm">{i.quantity}</span>
                    <button className="rounded-full p-2.5 hover:bg-gold-200 disabled:opacity-40" disabled={busy === i.id || i.quantity >= i.available_stock} onClick={() => run(i.id, () => setQty(i.id, i.quantity + 1))} aria-label="More"><Plus className="h-4 w-4" /></button>
                  </div>
                  <button className="flex items-center gap-1.5 text-sm text-cocoa-500 hover:text-blush-600" onClick={() => run(i.id, () => removeItem(i.id))}><Trash2 className="h-4 w-4" /> Remove</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <Summary cart={cart}>
          <Link to="/checkout" className={`btn-primary mt-6 w-full ${cart.has_issues ? 'pointer-events-none opacity-50' : ''}`} aria-disabled={cart.has_issues}>Continue to checkout</Link>
          <Link to="/shop" className="link mt-4 block text-center text-sm">Keep shopping</Link>
        </Summary>
      </div>
    </div>
  )
}

export function CheckoutPage() {
  useTitle('Checkout')
  const { user, setUser, cart, refreshCart, toast, store } = useApp()
  const nav = useNavigate()
  const [sel, setSel] = useState(null)
  const [note, setNote] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const addresses = user.addresses
  useEffect(() => { refreshCart() }, [refreshCart])
  useEffect(() => { if (!sel && addresses.length) setSel((addresses.find((a) => a.is_default) || addresses[0]).id) }, [addresses, sel])

  if (cart.items.length === 0 && !busy) return <div className="container-x py-16"><Empty title="Nothing to check out" action={<Link to="/shop" className="btn-primary">Back to the shop</Link>}>Add something to your cart first.</Empty></div>

  const place = async () => {
    setBusy(true); setError('')
    try {
      const order = await api.post('/orders', { address_id: sel, payment_method: 'upi', note: note.trim() || undefined })
      await refreshCart()
      nav(`/orders/${order.id}/confirmation`, { replace: true })
    } catch (e) {
      setError(e.message); setBusy(false); refreshCart()
    }
  }

  return (
    <div className="container-x py-12 sm:py-16">
      <img src={LOGO_BADGE} alt="Tiny Treasures by Y" className="mb-6 hidden h-10 sm:block" />
      <h1 className="text-5xl sm:text-6xl">Checkout</h1>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="space-y-12">
          <section>
            <h2 className="border-b border-ink pb-3 text-3xl">Where should we send it?</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {addresses.map((a) => (
                <label key={a.id} className={`cursor-pointer rounded-2xl border-2 border-ink p-4 transition-all ${sel === a.id ? 'bg-gold-200 shadow-pop-sm' : 'bg-ivory-50 hover:bg-white'}`}>
                  <input type="radio" name="address" className="sr-only" checked={sel === a.id} onChange={() => setSel(a.id)} />
                  <div className="mb-1 flex items-center justify-between"><span className="font-medium">{a.label}</span>{sel === a.id && <Check className="h-4 w-4 text-gold-800" />}</div>
                  <AddressText a={a} />
                </label>
              ))}
              <button type="button" className="flex min-h-[120px] items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink font-bold text-cocoa-500 hover:bg-gold-200 hover:text-ink" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add a new address</button>
            </div>
          </section>
          <section>
            <h2 className="border-b border-ink pb-3 text-3xl">Payment</h2>
            <div className="mt-5 flex items-start gap-4 rounded-2xl border-2 border-ink bg-sage-100 p-4 shadow-pop-sm">
              <Check className="mt-0.5 h-5 w-5 text-gold-800" />
              <div><p className="font-extrabold">Online payment by UPI</p><p className="text-sm text-cocoa-500">After you place the order, we show a QR code and UPI ID. Pay with any UPI app and enter the transaction ID. We confirm your order once the payment is verified. We do not take cash on delivery.</p></div>
            </div>
          </section>
          <section>
            <h2 className="border-b border-ink pb-3 text-3xl">Anything we should know?</h2>
            <Field label="A note for the studio (optional)" className="mt-5"><textarea className="input min-h-[90px]" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Gift message, delivery timing, a favourite colour" /></Field>
          </section>
        </div>
        <Summary cart={cart}>
          <ul className="keyline mt-5 space-y-2 pt-4 text-sm text-cocoa-500">{cart.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{i.quantity} × {i.name}{i.variant_name ? `, ${i.variant_name}` : ''}</span><span>{money(i.line_total)}</span></li>)}</ul>
          <div className="mt-5"><ErrorNote>{error}</ErrorNote></div>
          <button className="btn-gold mt-5 w-full" disabled={busy || !sel || cart.has_issues || (store && !store.upi_id)} onClick={place}>{busy ? <Spinner className="h-5 w-5" /> : `Place order, ${money(cart.total)}`}</button>
          {store && !store.upi_id && <p className="mt-3 text-center text-sm text-blush-600">Online payment is not set up yet. Please contact us on WhatsApp to order.</p>}
          {!sel && <p className="mt-3 text-center text-sm text-cocoa-500">Choose or add an address to continue.</p>}
          {cart.has_issues && <p className="mt-3 text-center text-sm text-blush-600">Some items need your attention. <Link to="/cart" className="link">Review cart</Link></p>}
        </Summary>
      </div>
      <Modal open={adding} onClose={() => setAdding(false)} title="New delivery address">
        <AddressForm defaults={{ full_name: user.name, phone: user.phone || '' }} onCancel={() => setAdding(false)}
          onSaved={async (addr) => { setUser(await api.get('/auth/me')); setSel(addr.id); setAdding(false); toast('Address saved.') }} />
      </Modal>
    </div>
  )
}

export function ConfirmationPage() {
  useTitle('Order placed')
  const { id } = useParams()
  const { data: o, loading, error, reload } = useLoad(() => api.get(`/orders/${id}`), [id])
  if (loading && !o) return <PageLoader />
  if (error || !o) return <div className="container-x py-16"><ErrorNote>{error || 'Order not found'}</ErrorNote></div>
  return (
    <div className="container-x max-w-4xl py-12 sm:py-20">
      <div className="text-center">
        <img src={LOGO_FULL} alt="Tiny Treasures by Y" className="mx-auto h-36" />
        <h1 className="mt-8 text-5xl sm:text-6xl">Thank you, {o.customer_name.split(' ')[0]}</h1>
        <p className="mx-auto mt-4 max-w-lg text-lg text-cocoa-500">Your order <strong className="font-medium text-cocoa">{o.order_number}</strong> is saved. Pay by UPI below so we can start making it.</p>
      </div>
      <div className="mx-auto mt-10 max-w-2xl"><PayPanel order={o} onChange={reload} /></div>
      <div className="mt-12 grid items-start gap-10 md:grid-cols-2">
        <section className="panel p-6">
          <h2 className="text-3xl">What's in your order</h2>
          <OrderLines order={o} />
          <dl className="keyline space-y-2 pt-4 text-[15px]">
            <div className="flex justify-between"><dt className="text-cocoa-500">Subtotal</dt><dd>{money(o.subtotal)}</dd></div>
            <div className="flex justify-between"><dt className="text-cocoa-500">Delivery</dt><dd>{o.delivery_charge ? money(o.delivery_charge) : 'Free'}</dd></div>
            <div className="flex justify-between text-lg font-medium"><dt>Total to pay</dt><dd>{money(o.total)}</dd></div>
          </dl>
        </section>
        <section className="space-y-8">
          <div className="panel p-6"><h2 className="text-3xl">Delivering to</h2><div className="mt-3"><AddressText a={o.shipping_address} name /></div><div className="mt-4"><PaymentChip status={o.payment.status} /></div></div>
          <div className="panel p-6"><h2 className="mb-5 text-3xl">Order tracking</h2><Tracker order={o} /></div>
        </section>
      </div>
      <div className="mt-10 flex flex-wrap justify-center gap-4">
        <Link to={`/orders/${o.id}`} className="btn-ghost">View order</Link>
        <Link to="/shop" className="btn-primary">Keep shopping</Link>
      </div>
    </div>
  )
}
