import { Check, Clock, Copy, Smartphone } from 'lucide-react'
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { dateTime, money } from '../lib/format'
import { ErrorNote, Spinner } from './ui'

export function upiLink(store, order) {
  const p = new URLSearchParams({ pa: store.upi_id, pn: store.upi_payee_name || 'Tiny Treasures', am: (order.total / 100).toFixed(2), cu: 'INR', tn: order.order_number })
  return `upi://pay?${p.toString().replace(/\+/g, '%20')}`
}

/** Everything the customer needs to pay an order by UPI and tell us the transaction ID. */
export default function PayPanel({ order, onChange }) {
  const { store, toast } = useApp()
  const [qr, setQr] = useState('')
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const status = order.payment.status
  const open = ['pending', 'failed'].includes(status) && order.status !== 'cancelled'
  const link = open && store?.upi_id ? upiLink(store, order) : ''
  useEffect(() => {
    if (!link) { setQr(''); return }
    QRCode.toDataURL(link, { margin: 1, width: 240, color: { dark: '#2B1C16', light: '#FFFFFF' } }).then(setQr).catch(() => setQr(''))
  }, [link])

  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('Copied.') } catch { toast('Copy it by hand: ' + text, 'err') } }
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { await api.post(`/orders/${order.id}/payment-reference`, { reference: ref.trim() }); setRef(''); toast('Thank you. We will check your payment shortly.'); onChange?.() }
    catch (x) { setErr(x.message) } finally { setBusy(false) }
  }

  if (order.status === 'cancelled' && !['refund_pending', 'refunded'].includes(status)) return null
  if (status === 'paid') return <div className="panel flex items-center gap-3 bg-sage-100 p-5"><Check className="h-6 w-6 shrink-0" /><div><p className="font-extrabold">Payment received</p><p className="text-sm text-cocoa-500">{order.payment.reference ? `Transaction ${order.payment.reference}. ` : ''}Thank you!</p></div></div>
  if (status === 'submitted') return <div className="panel bg-sky-100 p-5"><p className="flex items-center gap-2 font-extrabold"><Clock className="h-5 w-5" /> Payment being checked</p><p className="mt-1 text-sm text-cocoa-500">You sent transaction ID <b className="text-ink">{order.payment.reference}</b>. We confirm your order as soon as we see the money.</p></div>
  if (status === 'refund_pending') return <div className="panel bg-peach p-5"><p className="font-extrabold">Refund on its way</p><p className="mt-1 text-sm">This order was cancelled after payment. We will return {money(order.total)} to your UPI account and update this page.</p></div>
  if (status === 'refunded') return <div className="panel bg-blush-100 p-5"><p className="font-extrabold">Refunded</p><p className="mt-1 text-sm">{money(order.total)} was returned to you.</p></div>
  if (!open) return null

  return (
    <section className="panel overflow-hidden">
      <div className="border-b-2 border-ink bg-gold px-5 py-3"><h2 className="text-2xl">Pay {money(order.total)} by UPI</h2></div>
      <div className="space-y-5 p-5">
        {status === 'failed' && <ErrorNote>We could not find that payment. Please check the transaction ID and send it again, or pay again below.</ErrorNote>}
        {!store?.upi_id ? <ErrorNote>The shop's UPI details are not set yet. Please contact us on WhatsApp.</ErrorNote> : (
          <>
            <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
              {qr && <img src={qr} alt={`UPI QR code for ${money(order.total)}`} className="mx-auto h-44 w-44 rounded-xl border-2 border-ink bg-white p-1" />}
              <div className="space-y-3 text-[15px]">
                <p>Scan with any UPI app (GPay, PhonePe, Paytm, BHIM) or send to:</p>
                <div className="flex items-center gap-2"><code className="rounded-lg border-2 border-ink bg-white px-3 py-1.5 font-bold">{store.upi_id}</code><button type="button" className="btn-ghost btn-sm" onClick={() => copy(store.upi_id)} aria-label="Copy UPI ID"><Copy className="h-4 w-4" /></button></div>
                <p className="text-sm text-cocoa-500">Amount: <b className="text-ink">{money(order.total)}</b>. Note: <b className="text-ink">{order.order_number}</b></p>
                <a href={link} className="btn-primary btn-sm sm:hidden"><Smartphone className="h-4 w-4" /> Open my UPI app</a>
              </div>
            </div>
            {store.payment_instructions && <p className="text-sm text-cocoa-500">{store.payment_instructions}</p>}
            <form onSubmit={submit} className="keyline space-y-3 pt-4">
              <label htmlFor="utr" className="label">After paying, enter the UPI transaction ID</label>
              <div className="flex flex-wrap gap-3">
                <input id="utr" className="input min-w-[200px] flex-1" required minLength={6} maxLength={40} pattern="[A-Za-z0-9\-]{6,40}" placeholder="12-digit UPI Ref No. / UTR" value={ref} onChange={(e) => setRef(e.target.value)} />
                <button className="btn-gold" disabled={busy}>{busy ? <Spinner className="h-5 w-5" /> : 'I have paid'}</button>
              </div>
              <ErrorNote>{err}</ErrorNote>
              {order.payment_due_at && <p className="text-xs text-cocoa-300">Please pay by {dateTime(order.payment_due_at)}, or the order is cancelled automatically.</p>}
            </form>
          </>
        )}
      </div>
    </section>
  )
}
