import { useState } from 'react'
import { CustomChip, ErrorNote, Field, Modal, PageLoader, Pagination, Spinner, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { CUSTOM_LABEL, dateOnly, dateTime, money, toPaise, toRupees } from '../lib/format'
import { PageHead, Row, SearchBox, Table, Thead, useDebounced } from './kit'

function Detail({ id, onChanged, onClose }) {
  const { toast } = useApp()
  const { data: r, loading, error, reload } = useLoad(() => api.get(`/admin/custom-requests/${id}`), [id])
  const [q, setQ] = useState(null)
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (loading && !r) return <PageLoader />
  if (error || !r) return <ErrorNote>{error || 'Not found'}</ErrorNote>
  const canQuote = ['submitted', 'quoted'].includes(r.status)
  const form = q || { price: toRupees(r.quote?.price), delivery: toRupees(r.quote?.delivery_charge) || '0', days: r.quote?.ready_in_days || '', note: r.quote?.note || '' }
  const setForm = (v) => setQ({ ...form, ...v })
  const run = async (fn, ok) => { setBusy(true); setErr(''); try { await fn(); toast(ok); setQ(null); setRejecting(false); await reload(); onChanged() } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  const send = (e) => { e.preventDefault(); run(() => api.post(`/admin/custom-requests/${r.id}/quote`, { price: toPaise(form.price), delivery_charge: toPaise(form.delivery), ready_in_days: form.days ? Number(form.days) : undefined, note: form.note.trim() || undefined }), 'Quote sent to the customer.') }
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2"><CustomChip status={r.status} /><span className="text-sm text-cocoa-300">{r.request_number} · {dateTime(r.created_at)}</span></div>
        <div><h3 className="text-2xl">{r.item}</h3><p className="text-sm text-cocoa-500">{r.category}{r.size ? `, ${r.size}` : ''}</p></div>
        {r.options.length > 0 && <p className="text-sm"><b>Extras:</b> {r.options.join(', ')}</p>}
        <p className="whitespace-pre-line rounded-xl border-2 border-ink bg-white p-3 text-cocoa-500">{r.details}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-cocoa-300">Customer</dt><dd>{r.customer_name}</dd>
          <dt className="text-cocoa-300">Email</dt><dd>{r.customer_email}</dd>
          {r.customer_phone && <><dt className="text-cocoa-300">Phone</dt><dd>{r.customer_phone}</dd></>}
          {r.budget && <><dt className="text-cocoa-300">Budget</dt><dd>{money(r.budget)}</dd></>}
          {r.needed_by && <><dt className="text-cocoa-300">Needed by</dt><dd>{r.needed_by}</dd></>}
        </dl>
        {r.reference_images.length > 0 && <div className="flex flex-wrap gap-3">{r.reference_images.map((im) => <a key={im.public_id} href={im.url} target="_blank" rel="noreferrer"><img src={im.url} alt="Reference" className="h-24 w-24 rounded-xl border-2 border-ink object-cover" /></a>)}</div>}
      </div>
      <div className="space-y-6">
        {canQuote ? (
          <form onSubmit={send} className="panel space-y-4 p-5">
            <h3 className="text-2xl">{r.status === 'quoted' ? 'Change the quote' : 'Send a quote'}</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Price of the piece (₹)"><input required inputMode="decimal" className="input" value={form.price} onChange={(e) => setForm({ price: e.target.value })} /></Field>
              <Field label="Delivery (₹)"><input required inputMode="decimal" className="input" value={form.delivery} onChange={(e) => setForm({ delivery: e.target.value })} /></Field>
            </div>
            <Field label="Ready in (days)"><input type="number" min="1" max="365" className="input" value={form.days} onChange={(e) => setForm({ days: e.target.value })} /></Field>
            <Field label="Note for the customer"><textarea rows={3} maxLength={500} className="input" value={form.note} onChange={(e) => setForm({ note: e.target.value })} /></Field>
            <p className="font-extrabold">Customer pays: {money(toPaise(form.price) + toPaise(form.delivery))}</p>
            <ErrorNote>{err}</ErrorNote>
            <div className="flex flex-wrap gap-3"><button className="btn-primary btn-sm" disabled={busy}>{busy ? <Spinner className="h-4 w-4 !text-ivory" /> : r.status === 'quoted' ? 'Send new quote' : 'Send quote'}</button>
              {r.status === 'submitted' && <button type="button" className="btn-danger btn-sm" onClick={() => setRejecting(true)}>We cannot make this</button>}</div>
          </form>
        ) : r.quote && <div className="panel p-5"><h3 className="text-2xl">Quote</h3><p className="mt-2">Piece {money(r.quote.price)}, delivery {money(r.quote.delivery_charge)}. <b>Total {money(r.quote.total)}</b></p>{r.order_id && <p className="mt-2 text-sm text-cocoa-500">The customer accepted. See it under Orders.</p>}</div>}
        {r.reject_reason && <p className="text-sm text-cocoa-500">Reason given: {r.reject_reason}</p>}
        <div><h3 className="mb-2 text-2xl">History</h3><ul className="space-y-1 text-sm">{r.history.map((h, i) => <li key={i} className="flex justify-between gap-3"><span className="font-bold">{CUSTOM_LABEL[h.status]}</span><span className="text-cocoa-300">{dateTime(h.at)} · {h.by}</span></li>)}</ul></div>
      </div>
      <Modal open={rejecting} onClose={() => setRejecting(false)} title="Say you cannot make it">
        <Field label="Reason shown to the customer (optional)"><input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <ErrorNote>{err}</ErrorNote>
        <button className="btn-danger mt-5" disabled={busy} onClick={() => run(() => api.post(`/admin/custom-requests/${r.id}/reject`, { reason: reason.trim() || undefined }), 'Request closed.')}>Close the request</button>
      </Modal>
    </div>
  )
}

export default function CustomOrders() {
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null)
  const dq = useDebounced(q)
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/custom-requests', { status, q: dq, page, page_size: 15 }), [status, dq, page])
  return (
    <>
      <PageHead title="Custom orders" sub="Look at each request, send a price, and the customer accepts and pays.">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Request number, item or customer" />
        <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }} aria-label="Filter by status"><option value="">All requests</option>{Object.entries(CUSTOM_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? <PageLoader /> : data && (data.items.length === 0 ? <p className="panel p-8 text-center text-cocoa-500">No custom requests yet. They appear here when customers ask for a made-to-order piece.</p> : (
        <>
          <Table>
            <Thead cols={['Request', 'Item', 'Customer', 'Date', 'Status', 'Quote']} />
            <tbody>{data.items.map((r) => (
              <Row key={r.id} onClick={() => setOpen(r.id)}>
                <td className="td font-medium">{r.request_number}</td><td className="td">{r.item}{r.size ? <span className="text-xs text-cocoa-300"> · {r.size}</span> : null}</td>
                <td className="td"><p>{r.customer_name}</p><p className="text-xs text-cocoa-300">{r.customer_email}</p></td>
                <td className="td text-cocoa-500">{dateOnly(r.created_at)}</td><td className="td"><CustomChip status={r.status} /></td>
                <td className="td font-medium">{r.quote ? money(r.quote.total) : '-'}</td>
              </Row>
            ))}</tbody>
          </Table>
          <Pagination page={data.page} pages={data.pages} onPage={setPage} />
        </>
      ))}
      <Modal open={!!open} onClose={() => setOpen(null)} title="Custom request" wide>{open && <Detail key={open} id={open} onChanged={reload} onClose={() => setOpen(null)} />}</Modal>
    </>
  )
}
