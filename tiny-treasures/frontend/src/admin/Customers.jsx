import { useState } from 'react'
import { AddressText } from '../components/Address'
import { ErrorNote, Modal, PageLoader, PaymentChip, Pagination, StatusChip, useLoad } from '../components/ui'
import { api } from '../lib/api'
import { dateOnly, money } from '../lib/format'
import { PageHead, Row, SearchBox, Table, Thead, useDebounced } from './kit'

function Detail({ id }) {
  const { data: c, loading, error } = useLoad(() => api.get(`/admin/customers/${id}`), [id])
  if (loading) return <PageLoader />
  if (error) return <ErrorNote>{error}</ErrorNote>
  return (
    <div className="space-y-6">
      <div><p className="text-xl font-medium">{c.name}</p><p className="text-cocoa-500">{c.email}{c.phone ? `, ${c.phone}` : ''}</p><p className="text-sm text-cocoa-300">Joined {dateOnly(c.created_at)}. {c.order_count} {c.order_count === 1 ? 'order' : 'orders'}, {money(c.total_spent)} spent.</p></div>
      <div><h3 className="mb-2 text-2xl">Saved addresses</h3>{c.addresses.length ? <div className="grid gap-4 sm:grid-cols-2">{c.addresses.map((a) => <div key={a.id} className="panel p-4"><p className="mb-1 font-medium">{a.label}</p><AddressText a={a} /></div>)}</div> : <p className="text-cocoa-500">None saved.</p>}</div>
      <div><h3 className="mb-2 text-2xl">Orders</h3>{c.orders.length ? (
        <ul className="divide-y divide-cocoa/10 border-y border-cocoa/10">{c.orders.map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span className="font-medium">{o.order_number}</span><span className="text-cocoa-500">{dateOnly(o.created_at)}</span><span className="flex gap-2"><StatusChip status={o.status} /><PaymentChip status={o.payment_status} /></span><span className="font-medium">{money(o.total)}</span></li>)}</ul>
      ) : <p className="text-cocoa-500">No orders yet.</p>}</div>
    </div>
  )
}

export default function Customers() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null)
  const dq = useDebounced(q)
  const { data, loading, error } = useLoad(() => api.get('/admin/customers', { q: dq, page, page_size: 20 }), [dq, page])
  return (
    <>
      <PageHead title="Customers" sub="Everyone who has made an account."><SearchBox value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Name, email or phone" /></PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? <PageLoader /> : data && (data.items.length === 0 ? <p className="panel p-8 text-center text-cocoa-500">No customers found yet.</p> : (
        <>
          <Table>
            <Thead cols={['Customer', 'Phone', 'Joined', 'Orders', 'Spent', 'Last order']} />
            <tbody>{data.items.map((c) => (
              <Row key={c.id} onClick={() => setOpen(c.id)}><td className="td"><p className="font-medium">{c.name}</p><p className="text-xs text-cocoa-300">{c.email}</p></td><td className="td text-cocoa-500">{c.phone || 'None'}</td><td className="td text-cocoa-500">{dateOnly(c.created_at)}</td><td className="td">{c.order_count}</td><td className="td font-medium">{money(c.total_spent)}</td><td className="td text-cocoa-500">{c.last_order_at ? dateOnly(c.last_order_at) : 'Never'}</td></Row>
            ))}</tbody>
          </Table>
          <Pagination page={data.page} pages={data.pages} onPage={setPage} />
        </>
      ))}
      <Modal open={!!open} onClose={() => setOpen(null)} title="Customer" wide>{open && <Detail id={open} />}</Modal>
    </>
  )
}
