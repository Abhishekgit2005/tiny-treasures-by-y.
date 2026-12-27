import { Check, X } from 'lucide-react'
import { dateTime, STATUS_LABEL } from '../lib/format'

const STEPS = ['pending', 'confirmed', 'processing', 'shipped', 'delivered']

/** Order tracking timeline driven entirely by the order's real status history. */
export function Tracker({ order }) {
  const at = Object.fromEntries(order.status_history.map((e) => [e.status, e]))
  if (order.status === 'cancelled') {
    return (
      <div className="flex items-start gap-3 rounded-2xl border-2 border-ink bg-blush-100 p-4">
        <X className="mt-0.5 h-5 w-5 text-blush-600" />
        <div>
          <p className="font-medium">This order was cancelled</p>
          <p className="text-sm text-cocoa-500">{dateTime(at.cancelled?.at || order.updated_at)}{order.cancel_reason ? `. ${order.cancel_reason}` : ''}</p>
        </div>
      </div>
    )
  }
  const current = STEPS.indexOf(order.status)
  return (
    <ol className="relative space-y-6">
      {STEPS.map((s, i) => {
        const done = i <= current
        return (
          <li key={s} className="relative flex gap-4">
            {i < STEPS.length - 1 && <span className={`absolute left-[13px] top-7 h-[calc(100%+0.5rem)] w-[3px] ${i < current ? 'bg-ink' : 'bg-ink/20'}`} />}
            <span className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${done ? 'border-ink bg-sage-400 text-ink' : 'border-ink/30 bg-ivory'}`}>{done && <Check className="h-4 w-4" />}</span>
            <div className={done ? '' : 'opacity-50'}>
              <p className="font-medium leading-7">{STATUS_LABEL[s]}</p>
              {at[s] && <p className="text-sm text-cocoa-500">{dateTime(at[s].at)}{at[s].note && s !== 'pending' ? `. ${at[s].note}` : ''}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function OrderLines({ order }) {
  return (
    <ul className="divide-y divide-cocoa/10">
      {order.items.map((i, k) => (
        <li key={k} className="flex gap-4 py-4">
          <div className="arch h-20 w-16 shrink-0 overflow-hidden bg-blush-100">{i.image_url && <img src={i.image_url} alt="" className="h-full w-full object-cover" />}</div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl leading-tight">{i.name}</p>
            {i.variant_name && <p className="text-sm text-cocoa-500">{i.variant_name}</p>}
            <p className="text-sm text-cocoa-300">Qty {i.quantity}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
