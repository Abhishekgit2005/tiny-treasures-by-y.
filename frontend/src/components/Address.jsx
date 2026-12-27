import { useState } from 'react'
import { Field, ErrorNote, Spinner } from './ui'
import { api } from '../lib/api'

export function AddressText({ a, name = false }) {
  return (
    <address className="text-sm not-italic leading-relaxed text-cocoa-500">
      {(name || true) && <span className="block text-cocoa">{a.full_name}</span>}
      {a.line1}{a.line2 ? `, ${a.line2}` : ''}{a.landmark ? `, near ${a.landmark}` : ''}<br />
      {a.city}, {a.state} {a.postal_code}<br />
      {a.phone}
    </address>
  )
}

const BLANK = { label: 'Home', full_name: '', phone: '', line1: '', line2: '', landmark: '', city: '', state: '', postal_code: '', country: 'India', is_default: false }

export function AddressForm({ address, defaults = {}, onSaved, onCancel }) {
  const [f, setF] = useState({ ...BLANK, ...defaults, ...(address || {}), line2: address?.line2 || '', landmark: address?.landmark || '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    const body = { ...f, line2: f.line2.trim() || null, landmark: f.landmark.trim() || null }
    delete body.id
    try { onSaved(address ? await api.put(`/account/addresses/${address.id}`, body) : await api.post('/account/addresses', body)) }
    catch (err) { setError(err.message); setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label="Full name"><input required className="input" value={f.full_name} onChange={set('full_name')} autoComplete="name" /></Field>
      <Field label="Phone"><input required className="input" inputMode="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" /></Field>
      <Field label="Address line 1" className="sm:col-span-2"><input required className="input" value={f.line1} onChange={set('line1')} autoComplete="address-line1" placeholder="House number, street" /></Field>
      <Field label="Address line 2 (optional)"><input className="input" value={f.line2} onChange={set('line2')} autoComplete="address-line2" /></Field>
      <Field label="Landmark (optional)"><input className="input" value={f.landmark} onChange={set('landmark')} /></Field>
      <Field label="City"><input required className="input" value={f.city} onChange={set('city')} autoComplete="address-level2" /></Field>
      <Field label="State"><input required className="input" value={f.state} onChange={set('state')} autoComplete="address-level1" /></Field>
      <Field label="PIN code"><input required className="input" inputMode="numeric" value={f.postal_code} onChange={set('postal_code')} autoComplete="postal-code" /></Field>
      <Field label="Save as"><input required className="input" value={f.label} onChange={set('label')} placeholder="Home, Work" /></Field>
      <label className="flex items-center gap-3 text-[15px] sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-[#D93A22]" checked={f.is_default} onChange={set('is_default')} /> Use as my default address</label>
      <div className="sm:col-span-2"><ErrorNote>{error}</ErrorNote></div>
      <div className="flex gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Save address'}</button>
        {onCancel && <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  )
}
