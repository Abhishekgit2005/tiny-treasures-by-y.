import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react'
import { cloneElement, isValidElement, useEffect, useId } from 'react'
import { useApp } from '../context/AppContext'
import { AVAILABILITY_LABEL, CUSTOM_LABEL, PAYMENT_LABEL, STATUS_LABEL } from '../lib/format'

export const Spinner = ({ className = '' }) => <Loader2 className={`animate-spin text-tomato ${className}`} aria-label="Loading" />

export function PageLoader() {
  return <div className="flex min-h-[40vh] items-center justify-center"><Spinner className="h-8 w-8" /></div>
}

export function ErrorNote({ children }) {
  if (!children) return null
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border-2 border-ink bg-blush-50 px-3.5 py-3 text-sm font-semibold text-cocoa">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-blush-600" /> <span>{children}</span>
    </div>
  )
}

export function Empty({ title, children, action }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <img src={LOGO_BADGE} alt="" className="h-16 w-16 object-contain" />
      <h3 className="text-2xl">{title}</h3>
      {children && <p className="text-cocoa-500">{children}</p>}
      {action}
    </div>
  )
}

export function Field({ label, error, hint, children, className = '' }) {
  // The label is tied to the control only (not wrapped around hints or buttons), so assistive tech
  // announces "Password", and the hint/error are read as a description.
  const id = useId()
  const descId = hint || error ? `${id}-desc` : undefined
  const control = isValidElement(children)
    ? cloneElement(children, { id, 'aria-describedby': descId, 'aria-invalid': error ? true : undefined })
    : children
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      {control}
      {hint && !error && <span id={descId} className="mt-1 block text-xs text-cocoa-300">{hint}</span>}
      {error && <span id={descId} className="mt-1 block text-xs text-blush-600">{error}</span>}
    </div>
  )
}

export function Toasts() {
  const { toasts } = useApp()
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border-2 border-ink px-4 py-3 text-sm font-bold shadow-pop ${t.kind === 'err' ? 'bg-blush-100' : 'bg-sage-100'}`}>
            {t.kind === 'err' ? <AlertCircle className="h-4 w-4 text-blush-600" /> : <CheckCircle2 className="h-4 w-4 text-sage-600" />}
            {t.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide = false }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [open, onClose])
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div role="dialog" aria-modal="true" aria-label={title} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border-2 border-ink bg-ivory shadow-lift sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`}>
            <div className="sticky top-0 z-10 flex items-center justify-between border-b-2 border-ink bg-gold px-6 py-4">
              <h2 className="text-2xl">{title}</h2>
              <button onClick={onClose} aria-label="Close" className="rounded-full border-2 border-ink bg-ivory-50 p-1 text-ink hover:bg-white"><X className="h-5 w-5" /></button>
            </div>
            <div className="p-6">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const STATUS_STYLE = {
  pending: 'bg-gold text-ink', confirmed: 'bg-sky-100 text-ink', processing: 'bg-sky-100 text-ink',
  shipped: 'bg-peach text-ink', delivered: 'bg-sage-400 text-ink', cancelled: 'bg-ivory-200 text-cocoa-500',
  paid: 'bg-sage-400 text-ink', failed: 'bg-tomato text-white', refunded: 'bg-blush-100 text-ink',
  submitted: 'bg-sky-100 text-ink', refund_pending: 'bg-peach text-ink', quoted: 'bg-gold text-ink', accepted: 'bg-sage-400 text-ink', declined: 'bg-ivory-200 text-cocoa-500', rejected: 'bg-ivory-200 text-cocoa-500', withdrawn: 'bg-ivory-200 text-cocoa-500',
}
export const StatusChip = ({ status }) => <span className={`chip ${STATUS_STYLE[status] || ''}`}>{STATUS_LABEL[status] || status}</span>
export const CustomChip = ({ status }) => <span className={`chip ${STATUS_STYLE[status] || 'bg-gold text-ink'}`}>{CUSTOM_LABEL[status] || status}</span>
export const PaymentChip = ({ status }) => <span className={`chip ${STATUS_STYLE[status] || 'bg-gold text-ink'}`}>{PAYMENT_LABEL[status] || status}</span>

export function Availability({ value }) {
  const tone = value === 'in_stock' ? 'bg-sage-400' : value === 'low_stock' ? 'bg-gold' : 'bg-tomato'
  return <span className="inline-flex items-center gap-2 text-sm font-bold text-cocoa-500"><span className={`h-3 w-3 rounded-full border-2 border-ink ${tone}`} />{AVAILABILITY_LABEL[value]}</span>
}

export function Pagination({ page, pages, onPage }) {
  if (pages <= 1) return null
  return (
    <div className="mt-8 flex items-center justify-center gap-4 text-sm">
      <button className="btn-ghost btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="text-cocoa-500">Page {page} of {pages}</span>
      <button className="btn-ghost btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  )
}

/** Small hook for data loading with loading/error state. */
import { useCallback as _uc, useEffect as _ue, useState as _us } from 'react'
import { LOGO_BADGE } from '../lib/brand'
export function useLoad(fn, deps = []) {
  const [state, setState] = _us({ data: null, loading: true, error: null })
  const run = _uc(async () => {
    setState((s) => ({ ...s, loading: true, error: null }))
    try { setState({ data: await fn(), loading: false, error: null }) }
    catch (e) { setState({ data: null, loading: false, error: e.message }) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  _ue(() => { run() }, [run])
  return { ...state, reload: run }
}
