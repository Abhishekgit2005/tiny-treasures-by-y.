import { useState } from 'react'
import { AddressText } from '../components/Address'
import { OrderLines, Tracker } from '../components/Tracker'
import { ErrorNote, Field, Modal, PageLoader, PaymentChip, Pagination, Spinner, StatusChip, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { dateOnly, dateTime, money, STATUS_LABEL } from '../lib/format'
import { PageHead, Row, SearchBox, Table, Thead, useDebounced } from './kit'

const NEXT = { pending: 'confirmed', confirmed: 'processing', processing: 'shipped', shipped: 'delivered' }
const NEXT_LABEL = { confirmed: 'Confirm order', processing: 'Start preparing', shipped: 'Mark as shipped', delivered: 'Mark as delivered' }

function OrderDetail({ id, onChanged, onClose }) {
  const { toast } = useApp()
  const { data: o, loading, error, reload } = useLoad(() => api.get(`/admin/orders/${id}`), [id])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')
  if (loading && !o) return <PageLoader />
  if (error || !o) return <ErrorNote>{error || 'Order not found'}</ErrorNote>

  const act = async (key, fn, ok) => {
    setBusy(key)
    try { await fn(); toast(ok); setNote(''); await reload(); onChanged() } catch (e) { toast(e.message, 'err'); reload() } finally { setBusy('') }
  }
  const setStatus = (status, ok) => act(status, () => api.patch(`/admin/orders/${o.id}/status`, { status, note: note.trim() || undefined }), ok)
  const next = NEXT[o.status]
  const closed = ['delivered', 'cancelled'].includes(o.status)

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2"><StatusChip status={o.status} /><PaymentChip status={o.payment.status} /><span className="text-sm text-cocoa-300">{dateTime(o.created_at)}</span></div>
        <div><h3 className="text-2xl">Customer</h3><p className="mt-1">{o.customer_name}</p><p className="text-sm text-cocoa-500">{o.customer_email}</p></div>
        <div><h3 className="text-2xl">Deliver to</h3><div className="mt-1"><AddressText a={o.shipping_address} /></div></div>
        {o.customer_note && <div><h3 className="text-2xl">Customer's note</h3><p className="mt-1 text-cocoa-500">{o.customer_note}</p></div>}
        <div>
          <h3 className="text-2xl">Items</h3>
          <OrderLines order={o} />
          <dl className="keyline space-y-1.5 pt-3 text-[15px]">
            {o.items.map((i, k) => <div key={k} className="flex justify-between text-sm"><dt className="text-cocoa-500">{i.quantity} × {money(i.unit_price)}</dt><dd>{money(i.line_total)}</dd></div>)}
            <div className="flex justify-between"><dt className="text-cocoa-500">Delivery</dt><dd>{money(o.delivery_charge)}</dd></div>
            <div className="flex justify-between text-lg font-medium"><dt>Total</dt><dd>{money(o.total)}</dd></div>
          </dl>
        </div>
      </div>
      <div className="space-y-8">
        <div className="panel p-5">
          <h3 className="mb-4 text-2xl">Update the order</h3>
          <Field label="Note for the history (optional)" className="mb-4"><input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Courier name, tracking number" /></Field>
          <div className="flex flex-wrap gap-3">
            {next && <button className="btn-primary btn-sm" disabled={!!busy} onClick={() => setStatus(next, `Order ${STATUS_LABEL[next].toLowerCase()}.`)}>{busy === next ? <Spinner className="h-4 w-4 !text-ivory" /> : NEXT_LABEL[next]}</button>}
            {!closed && <button className="btn-danger btn-sm" disabled={!!busy} onClick={() => window.confirm('Cancel this order? Stock will be returned to the shelf. If the customer already paid, it is marked for refund.') && setStatus('cancelled', 'Order cancelled and stock restored.')}>Cancel order</button>}
            {closed && <p className="text-sm text-cocoa-500">This order is {o.status}. No further status changes.</p>}
          </div>
          <div className="keyline mt-5 space-y-3 pt-4">
            <p className="text-sm text-cocoa-500">Payment: online by UPI</p>
            <div className="flex flex-wrap items-center gap-2"><PaymentChip status={o.payment.status} />{o.payment.paid_at && <span className="text-xs text-cocoa-300">{dateTime(o.payment.paid_at)}</span>}</div>
            {o.payment.reference && <p className="rounded-xl border-2 border-ink bg-white p-3 text-sm">Customer's transaction ID: <b className="select-all">{o.payment.reference}</b><br /><span className="text-cocoa-500">Expected amount: <b>{money(o.total)}</b>. Match both with your UPI app before marking it received.</span></p>}
            {['pending', 'submitted', 'failed'].includes(o.payment.status) && o.status !== 'cancelled' && (
              <div className="flex flex-wrap gap-3">
                <button className="btn-gold btn-sm" disabled={!!busy} onClick={() => act('paid', () => api.patch(`/admin/orders/${o.id}/payment`, { status: 'paid' }), 'Payment recorded. The order is confirmed.')}>{busy === 'paid' ? <Spinner className="h-4 w-4" /> : 'Payment received'}</button>
                {['pending', 'submitted'].includes(o.payment.status) && <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => act('failed', () => api.patch(`/admin/orders/${o.id}/payment`, { status: 'failed' }), 'Marked as not found. The customer can try again.')}>Payment not found</button>}
              </div>
            )}
            {o.payment.status === 'paid' && <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => window.confirm('Mark this payment as refunded?') && act('refunded', () => api.patch(`/admin/orders/${o.id}/payment`, { status: 'refunded' }), 'Marked as refunded.')}>Mark refunded</button>}
            {o.payment.status === 'refund_pending' && <div className="space-y-2"><p className="text-sm font-bold text-blush-600">The order was cancelled after payment. Send {money(o.total)} back to the customer.</p><button className="btn-gold btn-sm" disabled={!!busy} onClick={() => act('refunded', () => api.patch(`/admin/orders/${o.id}/payment`, { status: 'refunded' }), 'Marked as refunded.')}>I have refunded it</button></div>}
          </div>
        </div>
        <div><h3 className="mb-4 text-2xl">History</h3><Tracker order={o} /></div>
      </div>
    </div>
  )
}

export default function Orders() {
  const [status, setStatus] = useState('')
  const [pay, setPay] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null)
  const dq = useDebounced(q)
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/orders', { status, payment_status: pay, q: dq, page, page_size: 15 }), [status, pay, dq, page])
  return (
    <>
      <PageHead title="Orders" sub="Move each order from received to delivered.">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Order number, name or email" />
        <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} aria-label="Filter by status"><option value="">All statuses</option>{Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="input w-auto" value={pay} onChange={(e) => { setPay(e.target.value); setPage(1) }} aria-label="Filter by payment"><option value="">Any payment</option><option value="pending">Awaiting payment</option><option value="submitted">To verify</option><option value="paid">Paid</option><option value="failed">Not found</option><option value="refund_pending">Refund due</option><option value="refunded">Refunded</option></select>
      </PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? <PageLoader /> : data && (data.items.length === 0 ? <p className="panel p-8 text-center text-cocoa-500">No orders match. New orders appear here as customers check out.</p> : (
        <>
          <Table>
            <Thead cols={['Order', 'Customer', 'Date', 'Items', 'Status', 'Payment', 'Total']} />
            <tbody>{data.items.map((o) => (
              <Row key={o.id} onClick={() => setOpen(o.id)}>
                <td className="td font-medium">{o.order_number}</td>
                <td className="td"><p>{o.customer_name}</p><p className="text-xs text-cocoa-300">{o.customer_email}</p></td>
                <td className="td text-cocoa-500">{dateOnly(o.created_at)}</td><td className="td">{o.item_count}</td>
                <td className="td"><StatusChip status={o.status} /></td><td className="td"><PaymentChip status={o.payment_status} /></td><td className="td font-medium">{money(o.total)}</td>
              </Row>
            ))}</tbody>
          </Table>
          <Pagination page={data.page} pages={data.pages} onPage={setPage} />
        </>
      ))}
      <Modal open={!!open} onClose={() => setOpen(null)} title="Order details" wide>{open && <OrderDetail key={open} id={open} onChanged={reload} onClose={() => setOpen(null)} />}</Modal>
    </>
  )
}
