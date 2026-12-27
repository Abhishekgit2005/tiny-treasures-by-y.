import { useEffect, useState } from 'react'
import { ErrorNote, Field, PageLoader, Spinner } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { toPaise, toRupees } from '../lib/format'
import { PageHead } from './kit'

const SOCIALS = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['pinterest', 'Pinterest'], ['whatsapp', 'WhatsApp number (digits only, with 91)'], ['youtube', 'YouTube']]

export default function SettingsPage() {
  const { loadStore, toast } = useApp()
  const [f, setF] = useState(null)
  const [products, setProducts] = useState([])
  useEffect(() => { api.get('/admin/products', { page_size: 100 }).then((r) => setProducts(r.items.filter((p) => p.is_active))).catch(() => {}) }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    api.get('/admin/settings').then((s) => setF({ ...s, hero_ids: [0, 1, 2].map((i) => (s.hero_product_ids || [])[i] || ''), upi_id: s.upi_id || '', upi_payee_name: s.upi_payee_name || '', payment_instructions: s.payment_instructions || '', payment_window_hours: String(s.payment_window_hours || 24), contact_email: s.contact_email || '', contact_phone: s.contact_phone || '', address: s.address || '', delivery_charge: toRupees(s.delivery_charge) || '0', free_delivery_threshold: toRupees(s.free_delivery_threshold), social_links: Object.fromEntries(SOCIALS.map(([k]) => [k, s.social_links?.[k] || ''])) })).catch((e) => setError(e.message))
  }, [])
  if (!f) return error ? <ErrorNote>{error}</ErrorNote> : <PageLoader />
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    const body = {
      business_name: f.business_name, tagline: f.tagline, description: f.description,
      hero_product_ids: f.hero_ids.filter(Boolean), upi_id: f.upi_id.trim() || null, upi_payee_name: f.upi_payee_name.trim() || null, payment_instructions: f.payment_instructions.trim() || null, payment_window_hours: Number(f.payment_window_hours) || 24, contact_email: f.contact_email.trim() || null, contact_phone: f.contact_phone.trim() || null, address: f.address.trim() || null,
      delivery_charge: toPaise(f.delivery_charge), free_delivery_threshold: f.free_delivery_threshold === '' ? null : toPaise(f.free_delivery_threshold),
      social_links: Object.fromEntries(SOCIALS.map(([k]) => [k, f.social_links[k].trim() || null])),
    }
    try { await api.put('/admin/settings', body); await loadStore(); toast('Store settings saved.') } catch (x) { setError(x.message) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHead title="Store settings" sub="What customers see across the shop." />
      <form onSubmit={save} className="max-w-3xl space-y-10">
        <section className="panel space-y-4 p-6">
          <h2 className="text-3xl">About the store</h2>
          <Field label="Business name"><input required minLength={2} className="input" value={f.business_name} onChange={set('business_name')} /></Field>
          <Field label="Tagline"><input maxLength={140} className="input" value={f.tagline} onChange={set('tagline')} /></Field>
          <Field label="Store description"><textarea rows={4} maxLength={1500} className="input" value={f.description} onChange={set('description')} /></Field>
        </section>
        <section className="panel grid gap-4 p-6 sm:grid-cols-2">
          <h2 className="text-3xl sm:col-span-2">Contact</h2>
          <Field label="Business email"><input type="email" className="input" value={f.contact_email} onChange={set('contact_email')} /></Field>
          <Field label="Phone"><input className="input" value={f.contact_phone} onChange={set('contact_phone')} /></Field>
          <Field label="Address" className="sm:col-span-2"><textarea rows={2} maxLength={300} className="input" value={f.address} onChange={set('address')} /></Field>
        </section>
        <section className="panel grid gap-4 p-6 sm:grid-cols-3">
          <h2 className="text-3xl sm:col-span-3">Home page pictures</h2>
          <p className="text-sm text-cocoa-500 sm:col-span-3">The three pictures at the top of the home page. Pick any of your products. Leave a slot on "Automatic" to use your featured pieces.</p>
          {[0, 1, 2].map((i) => (
            <Field key={i} label={`Picture ${i + 1}`}>
              <select className="input" value={f.hero_ids[i]} onChange={(e) => setF({ ...f, hero_ids: f.hero_ids.map((v, k) => (k === i ? e.target.value : v)) })}>
                <option value="">Automatic</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              {f.hero_ids[i] && (() => { const p = products.find((x) => x.id === f.hero_ids[i]); return p?.images?.[0] ? <img src={p.images[0].url} alt={p.name} className="mt-2 h-24 w-20 rounded-xl border-2 border-ink object-cover" /> : null })()}
            </Field>
          ))}
        </section>
        <section className="panel grid gap-4 p-6 sm:grid-cols-2">
          <h2 className="text-3xl sm:col-span-2">Online payment (UPI)</h2>
          <p className="text-sm text-cocoa-500 sm:col-span-2">Customers pay to this UPI ID and send you the transaction ID. You mark the order paid after checking your UPI app. Customers cannot check out until a UPI ID is saved.</p>
          <Field label="Your UPI ID" hint="For example: name@okhdfcbank"><input className="input" value={f.upi_id} onChange={set('upi_id')} placeholder="name@bank" /></Field>
          <Field label="Name shown in the UPI app"><input className="input" maxLength={80} value={f.upi_payee_name} onChange={set('upi_payee_name')} placeholder="Tiny Treasures" /></Field>
          <Field label="Hours to pay before auto-cancel" hint="Unpaid orders are cancelled and stock returns to the shelf."><input type="number" min="1" max="168" className="input" value={f.payment_window_hours} onChange={set('payment_window_hours')} /></Field>
          <Field label="Extra payment note (optional)" className="sm:col-span-2"><input className="input" maxLength={500} value={f.payment_instructions} onChange={set('payment_instructions')} /></Field>
        </section>
        <section className="panel grid gap-4 p-6 sm:grid-cols-2">
          <h2 className="text-3xl sm:col-span-2">Delivery</h2>
          <Field label="Delivery charge (₹)"><input required inputMode="decimal" className="input" value={f.delivery_charge} onChange={set('delivery_charge')} /></Field>
          <Field label="Free delivery from (₹)" hint="Leave empty to always charge delivery."><input inputMode="decimal" className="input" value={f.free_delivery_threshold} onChange={set('free_delivery_threshold')} /></Field>
        </section>
        <section className="panel grid gap-4 p-6 sm:grid-cols-2">
          <h2 className="text-3xl sm:col-span-2">Social links</h2>
          {SOCIALS.map(([k, l]) => <Field key={k} label={l}><input className="input" placeholder={k === 'whatsapp' ? '919203329997' : 'https://'} value={f.social_links[k]} onChange={(e) => setF({ ...f, social_links: { ...f.social_links, [k]: e.target.value } })} /></Field>)}
        </section>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Save settings'}</button>
      </form>
    </>
  )
}
