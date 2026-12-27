import { useState } from 'react'
import { Availability, ErrorNote, PageLoader, Pagination, Spinner, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { PageHead, Row, SearchBox, Table, Thead, Thumb, useDebounced } from './kit'

function StockEditor({ row, onDone }) {
  const { toast } = useApp()
  const [v, setV] = useState(String(row.stock))
  const [busy, setBusy] = useState(false)
  const apply = async (body) => {
    setBusy(true)
    try { const r = await api.patch(`/admin/products/${row.id}/stock`, body); setV(String(r.stock)); onDone(); toast(`${row.name}: stock is now ${r.stock}.`) } catch (e) { toast(e.message, 'err') } finally { setBusy(false) }
  }
  return (
    <div className="flex items-center gap-2">
      <button className="btn-ghost btn-sm !px-3" disabled={busy || row.stock <= 0} onClick={() => apply({ delta: -1 })} aria-label={`Remove one ${row.name}`}>-1</button>
      <input aria-label={`Stock for ${row.name}`} type="number" min="0" className="input w-20 text-center" value={v} onChange={(e) => setV(e.target.value)} />
      <button className="btn-ghost btn-sm !px-3" disabled={busy} onClick={() => apply({ delta: 1 })} aria-label={`Add one ${row.name}`}>+1</button>
      <button className="btn-primary btn-sm" disabled={busy || v === '' || Number(v) === row.stock} onClick={() => apply({ stock: parseInt(v, 10) })}>{busy ? <Spinner className="h-4 w-4 !text-ivory" /> : 'Set'}</button>
    </div>
  )
}

export default function Inventory() {
  const [q, setQ] = useState('')
  const [low, setLow] = useState(false)
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/inventory', { q: dq, low_only: low || undefined, page, page_size: 20 }), [dq, low, page])
  return (
    <>
      <PageHead title="Inventory" sub="Update stock as you make or sell pieces.">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search by name or code" />
        <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" className="h-4 w-4 accent-[#D93A22]" checked={low} onChange={(e) => { setLow(e.target.checked); setPage(1) }} /> Low stock only</label>
      </PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? <PageLoader /> : data && (data.items.length === 0 ? <p className="panel p-8 text-center text-cocoa-500">{low ? 'Nothing is running low.' : 'No products yet.'}</p> : (
        <>
          <Table>
            <Thead cols={['Product', 'Category', 'Status', 'Warn at', 'Stock']} />
            <tbody>{data.items.map((r) => (
              <Row key={r.id}>
                <td className="td"><div className="flex items-center gap-3"><Thumb src={r.image_url} /><div><p className="font-medium">{r.name}</p>{r.sku && <p className="text-xs text-cocoa-300">{r.sku}</p>}</div></div></td>
                <td className="td text-cocoa-500">{r.category_name || 'None'}</td>
                <td className="td"><Availability value={r.availability} />{!r.is_active && <p className="text-xs text-cocoa-300">Hidden from shop</p>}</td>
                <td className="td text-cocoa-500">{r.low_stock_threshold}</td>
                <td className="td"><StockEditor key={`${r.id}-${r.stock}`} row={r} onDone={reload} /></td>
              </Row>
            ))}</tbody>
          </Table>
          <Pagination page={data.page} pages={data.pages} onPage={setPage} />
        </>
      ))}
    </>
  )
}
