import { AlertTriangle, ClipboardList, Hourglass, IndianRupee, PackageCheck, Package, Sparkles, Users, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorNote, PageLoader, PaymentChip, StatusChip, useLoad } from '../components/ui'
import { api } from '../lib/api'
import { dateOnly, money } from '../lib/format'
import { PageHead, Row, Table, Thead, Thumb } from './kit'

function Stat({ icon: Icon, label, value, note, to }) {
  const inner = (
    <div className="panel flex h-full items-start gap-4 p-5 transition-colors hover:border-gold">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center bg-blush-100 text-cocoa"><Icon className="h-5 w-5" /></div>
      <div className="min-w-0"><p className="text-sm text-cocoa-500">{label}</p><p className="font-display text-4xl leading-tight">{value}</p>{note && <p className="text-xs text-cocoa-300">{note}</p>}</div>
    </div>
  )
  return to ? <Link to={to}>{inner}</Link> : inner
}

/** Daily sales bars drawn straight from the API's daily series. */
function SalesChart({ daily }) {
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...daily.map((d) => d.sales))
  const w = 600, h = 180, gap = 4, bw = (w - gap * (daily.length - 1)) / daily.length
  const hv = hover != null ? daily[hover] : null
  return (
    <div>
      <div className="mb-2 h-5 text-sm text-cocoa-500" aria-live="polite">{hv ? `${dateOnly(hv.date)}: ${money(hv.sales)} from ${hv.orders} ${hv.orders === 1 ? 'order' : 'orders'}` : 'Hover a bar for the day’s sales'}</div>
      <svg viewBox={`0 0 ${w} ${h + 22}`} className="w-full" role="img" aria-label="Sales for the last 30 days">
        <line x1="0" x2={w} y1={h} y2={h} stroke="#2B1C16" strokeWidth="2" />
        {daily.map((d, i) => {
          const bh = d.sales ? Math.max(3, (d.sales / max) * (h - 8)) : 1.5
          return <rect key={d.date} x={i * (bw + gap)} y={h - bh} width={bw} height={bh} rx="3" stroke={d.sales ? '#2B1C16' : 'none'} strokeWidth="2" fill={hover === i ? '#D12A3C' : d.sales ? '#F5C93C' : '#E3CFAE'} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        })}
        <text x="0" y={h + 16} fontSize="11" fill="#53423A">{dateOnly(daily[0].date)}</text>
        <text x={w} y={h + 16} fontSize="11" fill="#53423A" textAnchor="end">Today</text>
      </svg>
    </div>
  )
}

export default function Dashboard() {
  const { data: d, loading, error, reload } = useLoad(() => api.get('/admin/dashboard'))
  if (loading && !d) return <PageLoader />
  if (error) return <ErrorNote>{error}</ErrorNote>
  return (
    <>
      <PageHead title="Overview" sub="How the shop is doing, straight from your orders."><button className="btn-ghost btn-sm" onClick={reload}>Refresh</button></PageHead>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={Wallet} label="Payments to check" value={d.payments_to_verify} note="Customer sent a transaction ID" to="/admin/orders" />
        <Stat icon={Sparkles} label="Custom requests waiting" value={d.custom_requests_waiting} note="Waiting for your price" to="/admin/custom" />
        <Stat icon={Package} label="Products" value={d.total_products} note={`${d.active_products} visible in the shop`} to="/admin/products" />
        <Stat icon={ClipboardList} label="Orders" value={d.total_orders} note={`${d.cancelled_orders} cancelled`} to="/admin/orders" />
        <Stat icon={Users} label="Customers" value={d.total_customers} to="/admin/customers" />
        <Stat icon={Hourglass} label="Waiting for you" value={d.pending_orders} note={`${d.in_progress_orders} in progress`} to="/admin/orders" />
        <Stat icon={PackageCheck} label="Completed orders" value={d.completed_orders} />
        <Stat icon={IndianRupee} label="Total sales" value={money(d.total_sales)} note="All orders except cancelled" />
        <Stat icon={Wallet} label="Money received" value={money(d.collected_revenue)} note={`${money(d.outstanding_payments)} not paid yet`} />
        <Stat icon={IndianRupee} label="Last 30 days" value={money(d.sales_last_30_days)} note={`${money(d.sales_today)} today`} />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <section className="panel p-6"><h2 className="mb-4 text-3xl">Sales, last 30 days</h2><SalesChart daily={d.daily} /></section>
        <section className="panel p-6">
          <div className="mb-4 flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-gold-800" /><h2 className="text-3xl">Running low</h2></div>
          {d.low_stock.length === 0 ? <p className="text-cocoa-500">Every piece is well stocked.</p> : (
            <ul className="divide-y divide-ink/15">
              {d.low_stock.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3"><Thumb src={p.image_url} className="h-12 w-9" /><span className="min-w-0 flex-1 truncate">{p.name}</span><span className={`chip ${p.stock <= 0 ? 'bg-blush-600 text-white' : 'bg-gold-200 text-gold-800'}`}>{p.stock <= 0 ? 'Sold out' : `${p.stock} left`}</span></li>
              ))}
            </ul>
          )}
          <Link to="/admin/inventory" className="link mt-4 inline-block text-sm">Open inventory</Link>
        </section>
      </div>

      <section className="mt-8">
        <h2 className="mb-3 text-3xl">Latest orders</h2>
        {d.recent_orders.length === 0 ? <p className="panel p-6 text-cocoa-500">No orders yet. They'll appear here as they come in.</p> : (
          <Table>
            <Thead cols={['Order', 'Customer', 'Date', 'Status', 'Payment', 'Total']} />
            <tbody>{d.recent_orders.map((o) => (
              <Row key={o.id}><td className="td font-medium"><Link className="link" to="/admin/orders">{o.order_number}</Link></td><td className="td">{o.customer_name}</td><td className="td text-cocoa-500">{dateOnly(o.created_at)}</td><td className="td"><StatusChip status={o.status} /></td><td className="td"><PaymentChip status={o.payment_status} /></td><td className="td font-medium">{money(o.total)}</td></Row>
            ))}</tbody>
          </Table>
        )}
      </section>
    </>
  )
}
