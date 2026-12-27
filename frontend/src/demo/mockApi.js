/**
 * PREVIEW ONLY. A small in-browser stand-in for the FastAPI backend so the single HTML file works offline.
 * It follows the same rules as the real API (server-side pricing, atomic-style stock reservation, order status
 * transitions, UPI payment verified by the owner, cancellation restores stock) but keeps everything in memory: a refresh resets it.
 * The real application never imports this file.
 */
const hex = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')
const now = () => new Date().toISOString()
const ago = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString()
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item'

class HttpError extends Error { constructor(status, message) { super(message); this.status = status } }
const bad = (m) => new HttpError(400, m), notFound = (m) => new HttpError(404, m), conflict = (m) => new HttpError(409, m)

// ---------------------------------------------------------------- catalog data
import CATALOG from '../data/shop-catalog.json'
const PHOTO_FILES = import.meta.glob('../assets/photos/*.jpg', { eager: true, import: 'default' })
const PHOTO = Object.fromEntries(Object.entries(PHOTO_FILES).map(([k, v]) => [k.split('/').pop().replace('.jpg', ''), v]))
// localStorage is small, so bundled photos are saved as short tokens and turned back into images on load.
const TOKEN_OF = new Map(Object.entries(PHOTO).map(([k, v]) => [v, '@photo:' + k]))
const replacer = (_, v) => (typeof v === 'string' && TOKEN_OF.has(v) ? TOKEN_OF.get(v) : v)
const reviver = (_, v) => (typeof v === 'string' && v.startsWith('@photo:') ? PHOTO[v.slice(7)] : v)

// -------------------------------------------------------------------- state
const db = { users: [], categories: [], products: [], carts: {}, orders: [], customs: [], settings: null, session: null, seq: 1000 }
const initSettings = () => ({
  business_name: 'Tiny Treasures by Y', tagline: 'Made from scraps. Made with heart.',
  description: 'Tiny Treasures is all about small, cute, artistic things made by hand from raw materials and humble scraps. Every bead, brushstroke and clay curve is made one piece at a time, so no two treasures are ever exactly alike. Most pieces can be customised with a name, your favourite colours, or your own idea.',
  contact_email: 'tinytreasuresbyy@gmail.com', contact_phone: '+91 92033 29997', address: 'Nagda, Dhar, Madhya Pradesh, India',
  upi_id: 'sample-shop@upi', upi_payee_name: 'Tiny Treasures', payment_instructions: 'PREVIEW ONLY: this UPI ID is a sample. The owner enters the real one in Store settings.', payment_window_hours: 24, hero_product_ids: [],
  delivery_charge: 6000, free_delivery_threshold: 200000,
  social_links: { instagram: 'https://www.instagram.com/tinytreasures.by.y', facebook: null, pinterest: null, whatsapp: '919203329997', youtube: null },
})
const addr = (o = {}) => ({ id: hex(), label: 'Home', full_name: 'Demo Customer', phone: '9876543210', line1: '12 Rose Lane', line2: null, landmark: null, city: 'Pune', state: 'Maharashtra', postal_code: '411001', country: 'India', is_default: true, ...o })

function seed() {
  db.settings = initSettings()
  const cats = {}
  CATALOG.categories.forEach((c, n) => { const o = { id: hex(), name: c.name, slug: slugify(c.name), description: c.description, sort_order: n + 1, is_active: true }; db.categories.push(o); cats[c.name] = o })
  CATALOG.products.forEach((d, n) => {
    const rows = d.variants.length ? d.variants : [[null, d.price]]
    const base = Math.min(...rows.map((r) => r[1])) * 100
    const variants = d.variants.length ? d.variants.map(([name, pr]) => ({ id: hex(), name, price_adjustment: pr * 100 - base })) : []
    db.products.push({ id: hex(), name: d.name, slug: slugify(d.name), description: d.description, price: base, compare_at_price: null, category_id: cats[d.category].id, images: d.photos.map((k) => ({ url: PHOTO[k], public_id: 'demo/' + k })), variants, stock: [12, 8, 15, 6, 10, 4][n % 6], low_stock_threshold: 5, sku: 'TT-' + String(n + 1).padStart(3, '0'), tags: [d.category.toLowerCase()], is_featured: !!d.featured, is_active: true, created_at: ago(n), updated_at: now() })
  })
  const admin = { id: hex(), name: 'Store Owner', email: 'owner@demo.com', password: 'demo1234', role: 'admin', phone: null, addresses: [], created_at: ago(60) }
  const demo = { id: hex(), name: 'Demo Customer', email: 'demo@customer.com', password: 'demo1234', role: 'customer', phone: '9876543210', addresses: [addr()], created_at: ago(30) }
  const meera = { id: hex(), name: 'Meera Iyer', email: 'meera@example.com', password: 'demo1234', role: 'customer', phone: '9123456780', addresses: [addr({ full_name: 'Meera Iyer', city: 'Mumbai', line1: '4 Sea View' })], created_at: ago(20) }
  db.users.push(admin, demo, meera)
  const byName = (n) => db.products.find((p) => p.name === n)
  // payState: 'paid' | 'pending' | 'submitted'
  const mk = (user, lines, status, daysAgo, payState) => {
    const items = lines.map(([p, q, vi]) => { const v = vi != null ? p.variants[vi] : null; const up = p.price + (v?.price_adjustment || 0); return { product_id: p.id, name: p.name, image_url: p.images[0]?.url || null, variant_id: v?.id || null, variant_name: v?.name || null, unit_price: up, quantity: q, line_total: up * q } })
    const sub = items.reduce((a, i) => a + i.line_total, 0), del = sub >= db.settings.free_delivery_threshold ? 0 : db.settings.delivery_charge
    const steps = ['pending', 'confirmed', 'processing', 'shipped', 'delivered']
    const hist = steps.slice(0, steps.indexOf(status) + 1).map((s, i) => ({ status: s, at: ago(daysAgo, -i * 5), note: i === 0 ? 'Order placed' : null, by: i === 0 ? 'customer' : 'admin' }))
    const paid = payState === 'paid'
    db.orders.push({ id: hex(), order_number: `TT-${new Date(Date.now() - daysAgo * 864e5).toISOString().slice(2, 10).replace(/-/g, '')}-${hex().slice(0, 5).toUpperCase()}`, user_id: user.id, customer_name: user.name, customer_email: user.email, items, shipping_address: { ...user.addresses[0] }, subtotal: sub, delivery_charge: del, total: sub + del, currency: 'INR', payment: { method: 'upi', status: payState, reference: paid ? 'DEMO' + hex().slice(0, 8).toUpperCase() : payState === 'submitted' ? 'DEMO' + hex().slice(0, 8).toUpperCase() : null, submitted_at: paid || payState === 'submitted' ? ago(daysAgo, 1) : null, paid_at: paid ? ago(daysAgo - 1) : null }, payment_due_at: new Date(Date.now() - daysAgo * 864e5 + 24 * 36e5).toISOString(), custom_request_id: null, status, status_history: hist, customer_note: null, cancel_reason: null, created_at: ago(daysAgo), updated_at: now() })
  }
  mk(demo, [[byName('Customisable Mirror'), 1, 0], [byName('Clay Magnet'), 2, 0]], 'delivered', 12, 'paid')
  mk(meera, [[byName('Handmade Denim Bag'), 1, 2]], 'shipped', 4, 'paid')
  mk(meera, [[byName('Bag Charm'), 1, 1], [byName('Clay Phone Grip'), 1]], 'confirmed', 2, 'paid')
  mk(demo, [[byName('Normal Painting'), 1, 1]], 'pending', 0, 'pending')
  db.orders[3].created_at = ago(0, 3)
  mk(meera, [[byName('Custom Name Plaque'), 1, 0]], 'pending', 0, 'submitted')
  db.orders[4].created_at = ago(0, 5)
  mk(meera, [[byName('Bead Dazzled Painting'), 1, 0]], 'delivered', 7, 'paid')
}
seed()

// Preview only: keep changes in this browser so they survive a refresh.
// (The real app stores everything in MongoDB.)
const KEY = 'tt-preview-data-v3'
export function resetPreviewData() { try { localStorage.removeItem(KEY) } catch { /* ignore */ } location.reload() }
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || 'null', reviver)
  if (saved && saved.users && saved.products) Object.assign(db, { customs: [] }, saved)
} catch { /* start from the sample data */ }
// The preview's sign-in details always work, even if the saved data was changed in an earlier session.
;[['owner@demo.com', 'admin', 'Store Owner'], ['demo@customer.com', 'customer', 'Demo Customer']].forEach(([email, role, name]) => {
  const u = db.users.find((x) => x.email === email)
  if (u) { u.password = 'demo1234'; u.role = role } else db.users.push({ id: hex(), name, email, password: 'demo1234', role, phone: null, addresses: role === 'customer' ? [addr()] : [], created_at: now() })
})
let saveFailed = false
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db, replacer)); saveFailed = false } catch { saveFailed = true }
}

// --------------------------------------------------------------------- helpers
const avail = (p) => (p.stock <= 0 ? 'out_of_stock' : p.stock <= p.low_stock_threshold ? 'low_stock' : 'in_stock')
const catOf = (p) => { const c = db.categories.find((x) => x.id === p.category_id); return c ? { id: c.id, name: c.name, slug: c.slug } : null }
const pOut = (p) => ({ ...p, category: catOf(p), availability: avail(p) })
const page = (items, q, size = 12) => {
  const pg = Math.max(1, +q.page || 1), ps = Math.min(100, +q.page_size || size)
  return { items: items.slice((pg - 1) * ps, pg * ps), total: items.length, page: pg, page_size: ps, pages: Math.max(1, Math.ceil(items.length / ps)) }
}
const user = () => db.users.find((u) => u.id === db.session) || null
const authed = () => { const u = user(); if (!u) throw new HttpError(401, 'Not authenticated'); return u }
const customer = () => { const u = authed(); if (u.role !== 'customer') throw new HttpError(403, 'This area is for customer accounts'); return u }
const adminU = () => { const u = authed(); if (u.role !== 'admin') throw new HttpError(403, 'Administrator access required'); return u }
const uOut = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, addresses: u.addresses, created_at: u.created_at })
const token = (u) => ({ access_token: 'demo-' + u.id, token_type: 'bearer', expires_in: 43200, user: uOut(u) })
const cart = (u) => (db.carts[u.id] ||= [])
const unitPrice = (p, vid) => { if (!vid) return [p.price, null]; const v = p.variants.find((x) => x.id === vid); if (!v) throw new Error('variant'); return [Math.max(p.price + v.price_adjustment, 0), v.name] }
const deliveryFor = (sub) => (db.settings.free_delivery_threshold != null && sub >= db.settings.free_delivery_threshold ? 0 : db.settings.delivery_charge)

function cartOut(u) {
  const items = cart(u), byProd = {}
  items.forEach((i) => { byProd[i.product_id] = (byProd[i.product_id] || 0) + i.quantity })
  let sub = 0
  const lines = items.map((i) => {
    const p = db.products.find((x) => x.id === i.product_id)
    if (!p || !p.is_active) return { id: i.id, product_id: i.product_id, slug: null, name: p?.name || 'Unavailable item', image_url: p?.images[0]?.url || null, variant_id: i.variant_id, variant_name: null, unit_price: 0, quantity: i.quantity, line_total: 0, available_stock: 0, issue: 'No longer available' }
    let price, vn, issue = null
    try { [price, vn] = unitPrice(p, i.variant_id) } catch { price = p.price; vn = null; issue = 'This option is no longer available' }
    if (p.stock <= 0) issue = 'Out of stock'; else if (byProd[p.id] > p.stock) issue = `Only ${p.stock} left`
    if (!issue) sub += price * i.quantity
    return { id: i.id, product_id: p.id, slug: p.slug, name: p.name, image_url: p.images[0]?.url || null, variant_id: i.variant_id, variant_name: vn, unit_price: price, quantity: i.quantity, line_total: price * i.quantity, available_stock: p.stock, issue }
  })
  const del = sub > 0 ? deliveryFor(sub) : 0
  return { items: lines, item_count: lines.reduce((a, l) => a + l.quantity, 0), subtotal: sub, delivery_charge: del, total: sub + del, free_delivery_threshold: db.settings.free_delivery_threshold, has_issues: lines.some((l) => l.issue) }
}

const TRANS = { pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['delivered', 'cancelled'], delivered: [], cancelled: [] }
const NEEDS_PAYMENT = ['confirmed', 'processing', 'shipped', 'delivered']
const PAY_TRANS = { pending: ['paid', 'failed'], submitted: ['paid', 'failed'], failed: ['paid'], paid: ['refunded'], refund_pending: ['refunded', 'cancelled'], refunded: [], cancelled: [] }
const custCan = (o) => o.status === 'pending' && ['pending', 'failed'].includes(o.payment.status)
const oOut = (o, admin = false) => ({ ...o, can_cancel: admin ? TRANS[o.status].includes('cancelled') : custCan(o) })
const oSum = (o) => ({ id: o.id, order_number: o.order_number, customer_name: o.customer_name, customer_email: o.customer_email, item_count: o.items.reduce((a, i) => a + i.quantity, 0), total: o.total, status: o.status, payment_status: o.payment.status, payment_method: o.payment.method, created_at: o.created_at })
const release = (o) => o.items.forEach((i) => { if (!i.product_id) return; const p = db.products.find((x) => x.id === i.product_id); if (p) p.stock += i.quantity })
const push = (o, status, by, note) => { o.status = status; o.updated_at = now(); o.status_history.push({ status, at: now(), note: note || null, by }) }
function cancel(o, by, reason) {
  if (o.status === 'cancelled') throw conflict('This order is already cancelled')
  const ok = by === 'customer' ? custCan(o) : TRANS[o.status].includes('cancelled')
  if (!ok) throw conflict(by === 'customer' ? 'This order can no longer be cancelled online because payment has been sent. Please contact the store.' : `A ${o.status} order cannot be cancelled`)
  if (['pending', 'failed'].includes(o.payment.status)) o.payment.status = 'cancelled'
  else if (['paid', 'submitted'].includes(o.payment.status)) o.payment.status = 'refund_pending'
  o.cancel_reason = (reason || '').trim() || null
  push(o, 'cancelled', by, reason || 'Order cancelled'); release(o)
}
function expireUnpaid() {
  db.orders.filter((o) => o.status === 'pending' && ['pending', 'failed'].includes(o.payment.status) && new Date(o.payment_due_at) < new Date()).forEach((o) => cancel(o, 'system', 'Payment was not received in time'))
}
const paymentsReady = () => !!db.settings.upi_id

const ci = (s, q) => (s || '').toLowerCase().includes(q.toLowerCase())
const stat = (o) => o.status !== 'cancelled'

// ----------------------------------------------------------------------- routes
const R = []
const on = (m, re, fn) => R.push([m, new RegExp('^' + re + '$'), fn])

on('GET', '/settings', () => db.settings)
on('GET', '/categories', () => db.categories.filter((c) => c.is_active).sort((a, b) => a.sort_order - b.sort_order).map((c) => ({ ...c, product_count: db.products.filter((p) => p.is_active && p.category_id === c.id).length })))
on('GET', '/products', (_, { q }) => {
  let l = db.products.filter((p) => p.is_active)
  if (q.q) l = l.filter((p) => ci(p.name, q.q) || ci(p.description, q.q) || p.tags.some((t) => ci(t, q.q)))
  if (q.category) { const c = db.categories.find((x) => x.slug === q.category); l = c ? l.filter((p) => p.category_id === c.id) : [] }
  if (q.min_price) l = l.filter((p) => p.price >= +q.min_price)
  if (q.max_price) l = l.filter((p) => p.price <= +q.max_price)
  if (q.in_stock === 'true') l = l.filter((p) => p.stock > 0)
  if (q.featured === 'true') l = l.filter((p) => p.is_featured)
  const s = { price_asc: (a, b) => a.price - b.price, price_desc: (a, b) => b.price - a.price, name: (a, b) => a.name.localeCompare(b.name) }[q.sort] || ((a, b) => b.created_at.localeCompare(a.created_at))
  const r = page([...l].sort(s), q); r.items = r.items.map(pOut); return r
})
on('GET', '/products/hero', () => {
  let l = (db.settings.hero_product_ids || []).slice(0, 3).map((id) => db.products.find((p) => p.id === id)).filter((p) => p && p.is_active)
  if (!l.length) l = db.products.filter((p) => p.is_active && p.is_featured).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 3)
  return l.map(pOut)
})
on('GET', '/products/featured', (_, { q }) => db.products.filter((p) => p.is_active && p.is_featured).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, +q.limit || 8).map(pOut))
on('GET', '/products/recent', (_, { q }) => db.products.filter((p) => p.is_active).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, +q.limit || 8).map(pOut))
on('GET', '/products/([^/]+)', ([s]) => { const p = db.products.find((x) => x.slug === s && x.is_active); if (!p) throw notFound('Product not found'); return pOut(p) })

// auth
const strong = (pw) => { if (pw.length < 8) throw new HttpError(422, 'password: Password must be at least 8 characters long'); if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new HttpError(422, 'password: Password must contain at least one letter and one number') }
on('POST', '/auth/register', (_, { body: b }) => {
  if (!b.name || b.name.trim().length < 2) throw new HttpError(422, 'name: String should have at least 2 characters')
  if (!/^\S+@\S+\.\S+$/.test(b.email || '')) throw new HttpError(422, 'email: Enter a valid email address')
  strong(b.password || '')
  if (db.users.some((u) => u.email === b.email.toLowerCase())) throw conflict('An account with this email already exists')
  const u = { id: hex(), name: b.name.trim(), email: b.email.toLowerCase(), password: b.password, role: 'customer', phone: b.phone || null, addresses: [], created_at: now() }
  db.users.push(u); db.session = u.id; return [201, token(u)]
})
const login = (role) => (_, { body: b }) => {
  const u = db.users.find((x) => x.email === String(b.email || '').trim().toLowerCase())
  if (!u || u.password !== b.password || u.role !== role) throw new HttpError(401, 'Incorrect email or password')
  db.session = u.id; return token(u)
}
on('POST', '/auth/login', login('customer')); on('POST', '/auth/admin/login', login('admin'))
on('POST', '/auth/logout', () => { db.session = null; return { message: 'Signed out' } })
on('GET', '/auth/me', () => uOut(authed()))

// account
on('GET', '/account', () => uOut(customer()))
on('PATCH', '/account', (_, { body: b }) => { const u = customer(); if (b.name) u.name = b.name.trim(); if ('phone' in b) u.phone = b.phone || null; return uOut(u) })
on('POST', '/account/change-password', (_, { body: b }) => { const u = customer(); if (u.password !== b.current_password) throw bad('Current password is incorrect'); strong(b.new_password || ''); u.password = b.new_password; return { message: 'Password updated' } })
const normDefault = (u, id) => { if (!u.addresses.length) return; const pick = id || u.addresses.find((a) => a.is_default)?.id || u.addresses[0].id; u.addresses.forEach((a) => (a.is_default = a.id === pick)) }
const addrBody = (b) => { for (const k of ['full_name', 'phone', 'line1', 'city', 'state', 'postal_code']) if (!String(b[k] || '').trim()) throw new HttpError(422, `${k}: Field required`); if (!/^\+?[0-9][0-9 \-]{6,17}$/.test(b.phone)) throw new HttpError(422, 'phone: Enter a valid phone number'); return { label: b.label || 'Home', full_name: b.full_name, phone: b.phone, line1: b.line1, line2: b.line2 || null, landmark: b.landmark || null, city: b.city, state: b.state, postal_code: b.postal_code, country: b.country || 'India', is_default: !!b.is_default } }
on('GET', '/account/addresses', () => customer().addresses)
on('POST', '/account/addresses', (_, { body: b }) => { const u = customer(); const a = { id: hex(), ...addrBody(b) }; const first = !u.addresses.length; u.addresses.push(a); normDefault(u, b.is_default || first ? a.id : null); return [201, a] })
on('PUT', '/account/addresses/([^/]+)', ([id], { body: b }) => { const u = customer(); const i = u.addresses.findIndex((a) => a.id === id); if (i < 0) throw notFound('Address not found'); u.addresses[i] = { id, ...addrBody(b) }; normDefault(u, b.is_default ? id : null); return u.addresses[i] })
on('DELETE', '/account/addresses/([^/]+)', ([id]) => { const u = customer(); const n = u.addresses.length; u.addresses = u.addresses.filter((a) => a.id !== id); if (u.addresses.length === n) throw notFound('Address not found'); normDefault(u, null); return [204, null] })

// cart
on('GET', '/cart', () => cartOut(customer()))
on('POST', '/cart/items', (_, { body: b }) => {
  const u = customer(), p = db.products.find((x) => x.id === b.product_id)
  if (!p || !p.is_active) throw notFound('Product not found')
  if (p.variants.length && !b.variant_id) throw bad('Please choose an option')
  try { unitPrice(p, b.variant_id || null) } catch { throw bad("That option doesn't exist for this product") }
  const c = cart(u), ex = c.find((i) => i.product_id === p.id && (i.variant_id || null) === (b.variant_id || null))
  const others = c.filter((i) => i.product_id === p.id && i !== ex).reduce((a, i) => a + i.quantity, 0), nq = (ex?.quantity || 0) + (b.quantity || 1)
  if (p.stock <= 0) throw conflict(`'${p.name}' is out of stock`)
  if (nq + others > p.stock) throw conflict(`Only ${p.stock} of '${p.name}' available`)
  if (ex) ex.quantity = nq; else c.push({ id: hex(), product_id: p.id, variant_id: b.variant_id || null, quantity: b.quantity || 1 })
  return [201, cartOut(u)]
})
on('PATCH', '/cart/items/([^/]+)', ([id], { body: b }) => {
  const u = customer(), c = cart(u), it = c.find((i) => i.id === id); if (!it) throw notFound('Item not in cart')
  const p = db.products.find((x) => x.id === it.product_id); if (!p || !p.is_active) throw conflict('This product is no longer available')
  const others = c.filter((i) => i.product_id === it.product_id && i.id !== id).reduce((a, i) => a + i.quantity, 0)
  if (b.quantity + others > p.stock) throw conflict(`Only ${p.stock} of '${p.name}' available`)
  it.quantity = b.quantity; return cartOut(u)
})
on('DELETE', '/cart/items/([^/]+)', ([id]) => { const u = customer(); const n = cart(u).length; db.carts[u.id] = cart(u).filter((i) => i.id !== id); if (db.carts[u.id].length === n) throw notFound('Item not in cart'); return cartOut(u) })
on('DELETE', '/cart', () => { const u = customer(); db.carts[u.id] = []; return cartOut(u) })

// orders (customer)
on('POST', '/orders', (_, { body: b }) => {
  const u = customer(), c = cart(u)
  if (!paymentsReady()) throw new HttpError(503, 'Online payment is not set up yet. Please contact the store.')
  if (!c.length) throw bad('Your cart is empty')
  const a = u.addresses.find((x) => x.id === b.address_id); if (!a) throw bad('Please choose a valid delivery address')
  if (b.payment_method && b.payment_method !== 'upi') throw new HttpError(422, "payment_method: Input should be 'upi'")
  const lines = c.map((i) => {
    const p = db.products.find((x) => x.id === i.product_id)
    if (!p || !p.is_active) throw conflict('An item in your cart is no longer available. Please review your cart.')
    let up, vn; try { [up, vn] = unitPrice(p, i.variant_id) } catch { throw conflict(`The selected option for '${p.name}' is no longer available.`) }
    return { p, i, up, vn }
  })
  const reserved = []
  for (const l of lines) {
    if (l.p.stock < l.i.quantity) { reserved.forEach(([p, q]) => (p.stock += q)); throw conflict(l.p.stock <= 0 ? `'${l.p.name}' is out of stock` : `Only ${l.p.stock} of '${l.p.name}' left in stock`) }
    l.p.stock -= l.i.quantity; reserved.push([l.p, l.i.quantity])
  }
  const items = lines.map(({ p, i, up, vn }) => ({ product_id: p.id, name: p.name, image_url: p.images[0]?.url || null, variant_id: i.variant_id || null, variant_name: vn, unit_price: up, quantity: i.quantity, line_total: up * i.quantity }))
  const sub = items.reduce((s, i) => s + i.line_total, 0), del = deliveryFor(sub), d = new Date()
  const o = { id: hex(), order_number: `TT-${d.toISOString().slice(2, 10).replace(/-/g, '')}-${hex().slice(0, 5).toUpperCase()}`, user_id: u.id, customer_name: u.name, customer_email: u.email, items, shipping_address: { ...a }, subtotal: sub, delivery_charge: del, total: sub + del, currency: 'INR', payment: { method: 'upi', status: 'pending', reference: null, submitted_at: null, paid_at: null }, payment_due_at: new Date(Date.now() + db.settings.payment_window_hours * 36e5).toISOString(), custom_request_id: null, status: 'pending', status_history: [{ status: 'pending', at: now(), note: 'Order placed', by: 'customer' }], customer_note: (b.note || '').trim() || null, cancel_reason: null, created_at: now(), updated_at: now() }
  db.orders.push(o); db.carts[u.id] = []; return [201, oOut(o)]
})
on('GET', '/orders', (_, { q }) => { expireUnpaid(); const u = customer(); const r = page(db.orders.filter((o) => o.user_id === u.id).sort((a, b) => b.created_at.localeCompare(a.created_at)), q, 10); r.items = r.items.map(oSum); return r })
const own = (id) => { const u = customer(), o = db.orders.find((x) => x.id === id); if (!o || o.user_id !== u.id) throw notFound('Order not found'); return o }
on('GET', '/orders/([^/]+)', ([id]) => oOut(own(id)))
on('POST', '/orders/([^/]+)/payment-reference', ([id], { body: b }) => {
  const o = own(id), ref = String(b.reference || '').trim().toUpperCase()
  if (!/^[A-Z0-9-]{6,40}$/.test(ref)) throw bad('Enter the transaction ID from your UPI app (letters and numbers only, at least 6 characters).')
  if (o.status !== 'pending' || !['pending', 'failed', 'submitted'].includes(o.payment.status)) throw conflict('This order is not waiting for payment')
  if (db.orders.some((x) => x.id !== o.id && x.payment.reference === ref)) throw conflict('This transaction ID was already used for another order. Please check it.')
  o.payment.status = 'submitted'; o.payment.reference = ref; o.payment.submitted_at = now(); o.updated_at = now(); return oOut(o)
})
on('POST', '/orders/([^/]+)/cancel', ([id], { body: b }) => { const o = own(id); cancel(o, 'customer', b?.reason); return oOut(o) })

// ------------------------------------------------------------------------ admin
on('GET', '/admin/dashboard', () => {
  adminU(); expireUnpaid()
  const live = db.orders.filter(stat), sum = (l) => l.reduce((a, o) => a + o.total, 0)
  const total = sum(live), collected = sum(live.filter((o) => o.payment.status === 'paid'))
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const daily = Array.from({ length: 30 }, (_, i) => { const day = new Date(start.getTime() - (29 - i) * 864e5), key = day.toISOString().slice(0, 10); const os = live.filter((o) => new Date(o.created_at).toDateString() === day.toDateString()); return { date: key, orders: os.length, sales: sum(os) } })
  const low = db.products.filter((p) => p.is_active && p.stock <= p.low_stock_threshold).sort((a, b) => a.stock - b.stock)
  return {
    total_products: db.products.length, active_products: db.products.filter((p) => p.is_active).length, total_orders: db.orders.length, total_customers: db.users.filter((u) => u.role === 'customer').length,
    pending_orders: db.orders.filter((o) => o.status === 'pending').length, in_progress_orders: db.orders.filter((o) => ['confirmed', 'processing', 'shipped'].includes(o.status)).length,
    completed_orders: db.orders.filter((o) => o.status === 'delivered').length, cancelled_orders: db.orders.filter((o) => o.status === 'cancelled').length,
    total_sales: total, collected_revenue: collected, outstanding_payments: total - collected, sales_last_30_days: daily.reduce((a, d) => a + d.sales, 0), sales_today: daily[29].sales,
    payments_to_verify: db.orders.filter((o) => o.status !== 'cancelled' && o.payment.status === 'submitted').length, custom_requests_waiting: db.customs.filter((r) => r.status === 'submitted').length, out_of_stock_count: db.products.filter((p) => p.is_active && p.stock <= 0).length,
    low_stock: low.slice(0, 20).map((p) => ({ id: p.id, name: p.name, stock: p.stock, low_stock_threshold: p.low_stock_threshold, image_url: p.images[0]?.url || null })),
    recent_orders: [...db.orders].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6).map(oSum), daily,
  }
})
// categories
const catOut = (c) => ({ ...c, product_count: db.products.filter((p) => p.category_id === c.id).length })
const uniqCat = (name, id) => { if (db.categories.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== id)) throw conflict('A category with this name already exists') }
const uniqSlug = (list, base, id) => { let s = base, n = 2; while (list.some((x) => x.slug === s && x.id !== id)) s = `${base}-${n++}`; return s }
on('GET', '/admin/categories', () => { adminU(); return [...db.categories].sort((a, b) => a.sort_order - b.sort_order).map(catOut) })
on('POST', '/admin/categories', (_, { body: b }) => { adminU(); if (!b.name || b.name.trim().length < 2) throw new HttpError(422, 'name: String should have at least 2 characters'); uniqCat(b.name.trim()); const c = { id: hex(), name: b.name.trim(), slug: uniqSlug(db.categories, slugify(b.name)), description: b.description || null, sort_order: +b.sort_order || 0, is_active: b.is_active !== false }; db.categories.push(c); return [201, catOut(c)] })
on('PATCH', '/admin/categories/([^/]+)', ([id], { body: b }) => { adminU(); const c = db.categories.find((x) => x.id === id); if (!c) throw notFound('Category not found'); if (b.name) { uniqCat(b.name.trim(), id); c.name = b.name.trim(); c.slug = uniqSlug(db.categories, slugify(c.name), id) } for (const k of ['description', 'sort_order', 'is_active']) if (k in b) c[k] = b[k]; return catOut(c) })
on('DELETE', '/admin/categories/([^/]+)', ([id]) => { adminU(); const c = db.categories.find((x) => x.id === id); if (!c) throw notFound('Category not found'); const n = db.products.filter((p) => p.category_id === id).length; if (n) throw conflict(`${n} product${n !== 1 ? 's' : ''} use this category. Move or delete them first.`); db.categories = db.categories.filter((x) => x.id !== id); return [204, null] })
// products
const variantsFrom = (vs, price, existing = []) => vs.map((v) => { if (price + (+v.price_adjustment || 0) <= 0) throw new HttpError(422, `Option '${v.name}' would make the price zero or negative`); return { id: existing.some((e) => e.id === v.id) ? v.id : hex(), name: v.name.trim(), price_adjustment: +v.price_adjustment || 0 } })
const checkProduct = (b, partial) => {
  if (!partial || 'name' in b) if (!b.name || b.name.trim().length < 2) throw new HttpError(422, 'name: String should have at least 2 characters')
  if (!partial || 'price' in b) if (!(b.price > 0)) throw new HttpError(422, 'price: Input should be greater than 0')
  if ('stock' in b && b.stock != null && b.stock < 0) throw new HttpError(422, 'stock: Input should be greater than or equal to 0')
  if (b.category_id && !db.categories.some((c) => c.id === b.category_id)) throw new HttpError(422, 'Selected category does not exist')
}
const pFilter = (q) => {
  let l = [...db.products]
  if (q.q) l = l.filter((p) => ci(p.name, q.q) || ci(p.sku, q.q) || p.tags.some((t) => ci(t, q.q)))
  if (q.category_id) l = l.filter((p) => p.category_id === q.category_id)
  return { active: l.filter((p) => p.is_active), hidden: l.filter((p) => !p.is_active), low_stock: l.filter((p) => p.stock <= p.low_stock_threshold), out_of_stock: l.filter((p) => p.stock <= 0) }[q.state] || l
}
on('GET', '/admin/products', (_, { q }) => { adminU(); const r = page(pFilter(q).sort((a, b) => b.created_at.localeCompare(a.created_at)), q, 20); r.items = r.items.map(pOut); return r })
on('POST', '/admin/products', (_, { body: b }) => {
  adminU(); checkProduct(b, false)
  if (b.compare_at_price && b.compare_at_price <= b.price) throw new HttpError(422, 'compare_at_price must be higher than price')
  const p = { id: hex(), name: b.name.trim(), slug: uniqSlug(db.products, slugify(b.name)), description: b.description || '', price: b.price, compare_at_price: b.compare_at_price || null, category_id: b.category_id || null, images: [], variants: variantsFrom(b.variants || [], b.price), stock: b.stock || 0, low_stock_threshold: b.low_stock_threshold ?? 5, sku: b.sku || null, tags: (b.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean), is_featured: !!b.is_featured, is_active: b.is_active !== false, created_at: now(), updated_at: now() }
  db.products.push(p); return [201, pOut(p)]
})
const prod = (id) => { const p = db.products.find((x) => x.id === id); if (!p) throw notFound('Product not found'); return p }
on('GET', '/admin/products/([^/]+)', ([id]) => { adminU(); return pOut(prod(id)) })
on('PATCH', '/admin/products/([^/]+)', ([id], { body: b }) => {
  adminU(); const p = prod(id); checkProduct(b, true)
  for (const k of ['description', 'price', 'stock', 'low_stock_threshold', 'sku', 'tags', 'is_featured', 'is_active']) if (k in b && b[k] != null) p[k] = k === 'tags' ? b[k].map((t) => t.trim().toLowerCase()).filter(Boolean) : b[k]
  if (b.name) { p.name = b.name.trim(); p.slug = uniqSlug(db.products, slugify(p.name), p.id) }
  if (b.category_id) p.category_id = b.category_id; if (b.clear_category) p.category_id = null
  if (b.compare_at_price) p.compare_at_price = b.compare_at_price; if (b.clear_compare_at_price) p.compare_at_price = null
  if (p.compare_at_price && p.compare_at_price <= p.price) throw new HttpError(422, 'compare_at_price must be higher than price')
  if (b.variants) p.variants = variantsFrom(b.variants, p.price, p.variants)
  p.updated_at = now(); return pOut(p)
})
on('DELETE', '/admin/products/([^/]+)', ([id]) => { adminU(); prod(id); db.products = db.products.filter((p) => p.id !== id); return [204, null] })
on('PATCH', '/admin/products/([^/]+)/stock', ([id], { body: b }) => {
  adminU(); const p = prod(id)
  if ((b.stock == null) === (b.delta == null)) throw new HttpError(422, "Provide exactly one of 'stock' or 'delta'")
  if (b.stock != null) p.stock = b.stock; else { if (p.stock + b.delta < 0) throw conflict('Stock cannot go below zero'); p.stock += b.delta }
  return pOut(p)
})
on('POST', '/admin/products/([^/]+)/images', async ([id], { form }) => {
  adminU(); const p = prod(id), files = form.getAll('files')
  if (!files.length) throw bad('No files received')
  if (p.images.length + files.length > 8) throw bad('A product can have at most 8 images')
  for (const f of files) { if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) throw new HttpError(415, `'${f.name}': only JPEG, PNG or WebP images are allowed`); if (f.size > 5 * 1048576) throw new HttpError(413, `'${f.name}' is larger than 5 MB`) }
  const urls = await Promise.all(files.map((f) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f) })))
  urls.forEach((url) => p.images.push({ url, public_id: 'demo/' + hex() })); return [201, pOut(p)]
})
on('DELETE', '/admin/products/([^/]+)/images', ([id], { q }) => { adminU(); const p = prod(id); if (!p.images.some((i) => i.public_id === q.public_id)) throw notFound('Image not found on this product'); p.images = p.images.filter((i) => i.public_id !== q.public_id); return pOut(p) })
on('PUT', '/admin/products/([^/]+)/images/order', ([id], { body: b }) => { adminU(); const p = prod(id); const by = Object.fromEntries(p.images.map((i) => [i.public_id, i])); if (b.public_ids.length !== p.images.length || b.public_ids.some((x) => !by[x])) throw bad('The list must contain every current image exactly once'); p.images = b.public_ids.map((x) => by[x]); return pOut(p) })
on('GET', '/admin/inventory', (_, { q }) => {
  adminU(); let l = [...db.products]
  if (q.q) l = l.filter((p) => ci(p.name, q.q) || ci(p.sku, q.q)); if (q.low_only === 'true') l = l.filter((p) => p.stock <= p.low_stock_threshold)
  const r = page(l.sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name)), q, 30)
  r.items = r.items.map((p) => ({ id: p.id, name: p.name, sku: p.sku, image_url: p.images[0]?.url || null, category_name: catOf(p)?.name || null, stock: p.stock, low_stock_threshold: p.low_stock_threshold, availability: avail(p), is_active: p.is_active })); return r
})
// orders
on('GET', '/admin/orders', (_, { q }) => {
  adminU(); let l = [...db.orders]
  if (q.status) l = l.filter((o) => o.status === q.status); if (q.payment_status) l = l.filter((o) => o.payment.status === q.payment_status)
  if (q.q) l = l.filter((o) => ci(o.order_number, q.q) || ci(o.customer_name, q.q) || ci(o.customer_email, q.q))
  const r = page(l.sort((a, b) => b.created_at.localeCompare(a.created_at)), q, 20); r.items = r.items.map(oSum); return r
})
const ord = (id) => { const o = db.orders.find((x) => x.id === id); if (!o) throw notFound('Order not found'); return o }
on('GET', '/admin/orders/([^/]+)', ([id]) => { adminU(); return oOut(ord(id), true) })
on('PATCH', '/admin/orders/([^/]+)/status', ([id], { body: b }) => {
  adminU(); const o = ord(id)
  if (b.status === 'cancelled') cancel(o, 'admin', b.note)
  else {
    if (!TRANS[o.status].includes(b.status)) throw conflict(`Cannot move an order from '${o.status}' to '${b.status}'`)
    if (NEEDS_PAYMENT.includes(b.status) && o.payment.status !== 'paid') throw conflict('Mark the payment as received before moving this order forward')
    push(o, b.status, 'admin', b.note)
  }
  return oOut(o, true)
})
on('PATCH', '/admin/orders/([^/]+)/payment', ([id], { body: b }) => {
  adminU(); const o = ord(id)
  if (!(PAY_TRANS[o.payment.status] || []).includes(b.status)) throw conflict(`Payment is '${o.payment.status}' and cannot be changed to '${b.status}'`)
  if (o.status === 'cancelled' && ['paid', 'failed'].includes(b.status)) throw conflict('Payment cannot be accepted on a cancelled order')
  o.payment.status = b.status
  if (b.status === 'paid') { o.payment.paid_at = now(); if (o.status === 'pending') push(o, 'confirmed', 'admin', b.note || 'Payment received') }
  o.updated_at = now(); return oOut(o, true)
})
// ------------------------------------------------------------- custom orders
const crNumber = () => `CR-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${hex().slice(0, 5).toUpperCase()}`
const cEv = (r, status, by, note) => { r.status = status; r.updated_at = now(); r.history.push({ status, at: now(), note: note || null, by }) }
const quoteOut = (q) => (q ? { ...q, total: q.price + q.delivery_charge } : null)
const crOut = (r) => ({ ...r, quote: quoteOut(r.quote) })
const myReq = (id) => { const u = customer(), r = db.customs.find((x) => x.id === id); if (!r || r.user_id !== u.id) throw notFound('Request not found'); return r }
const anyReq = (id) => { const r = db.customs.find((x) => x.id === id); if (!r) throw notFound('Request not found'); return r }
const OPEN_C = ['submitted', 'quoted']
const needOpen = (r) => { if (!OPEN_C.includes(r.status)) throw conflict(`A ${r.status} request cannot be changed this way`) }
const readFile = (f) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f) })
on('POST', '/custom-requests', async (_, { form }) => {
  const u = customer()
  const g = (k) => String(form.get(k) || '').trim()
  if (g('category').length < 2) throw new HttpError(422, 'category: Field required')
  if (g('item').length < 2) throw new HttpError(422, 'item: Field required')
  if (g('details').length < 5) throw new HttpError(422, 'details: String should have at least 5 characters')
  if (db.customs.filter((r) => r.user_id === u.id && OPEN_C.includes(r.status)).length >= 10) throw new HttpError(429, 'You already have several open requests. Please wait for replies or withdraw one.')
  const files = form.getAll('images').filter((f) => f.name)
  if (files.length > 4) throw bad('You can add at most 4 reference photos')
  for (const f of files) { if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) throw new HttpError(415, `'${f.name}': only JPEG, PNG or WebP images are allowed`); if (f.size > 5 * 1048576) throw new HttpError(413, `'${f.name}' is larger than 5 MB`) }
  const urls = await Promise.all(files.map(readFile))
  const r = { id: hex(), request_number: crNumber(), user_id: u.id, customer_name: u.name, customer_email: u.email, customer_phone: g('phone') || u.phone, category: g('category'), item: g('item'), size: g('size') || null, options: form.getAll('options').map(String).filter(Boolean), details: g('details'), reference_images: urls.map((url) => ({ url, public_id: 'demo/' + hex() })), budget: g('budget') ? +g('budget') : null, needed_by: g('needed_by') || null, status: 'submitted', quote: null, order_id: null, reject_reason: null, history: [{ status: 'submitted', at: now(), note: 'Request sent', by: 'customer' }], created_at: now(), updated_at: now() }
  db.customs.push(r); return [201, crOut(r)]
})
on('GET', '/custom-requests', (_, { q }) => { const u = customer(); return page(db.customs.filter((r) => r.user_id === u.id).sort((a, b) => b.created_at.localeCompare(a.created_at)), q, 10) })
on('GET', '/custom-requests/([^/]+)', ([id]) => crOut(myReq(id)))
on('POST', '/custom-requests/([^/]+)/withdraw', ([id]) => { const r = myReq(id); needOpen(r); cEv(r, 'withdrawn', 'customer', 'Request withdrawn'); return crOut(r) })
on('POST', '/custom-requests/([^/]+)/decline', ([id]) => { const r = myReq(id); if (r.status !== 'quoted') throw conflict(`A ${r.status} request cannot be changed this way`); cEv(r, 'declined', 'customer', 'Quote declined'); return crOut(r) })
on('POST', '/custom-requests/([^/]+)/accept', ([id], { body: b }) => {
  const u = customer(), r = myReq(id)
  if (r.status !== 'quoted' || !r.quote) throw conflict('There is no quote to accept on this request')
  if (!paymentsReady()) throw new HttpError(503, 'Online payment is not set up yet. Please contact the store.')
  const a = u.addresses.find((x) => x.id === b.address_id); if (!a) throw bad('Please choose a valid delivery address')
  const q = r.quote, d = new Date()
  const item = { product_id: null, name: `Custom order: ${r.item}`, image_url: r.reference_images[0]?.url || null, variant_id: null, variant_name: [r.size, ...r.options].filter(Boolean).join(' / ') || null, unit_price: q.price, quantity: 1, line_total: q.price }
  const o = { id: hex(), order_number: `TT-${d.toISOString().slice(2, 10).replace(/-/g, '')}-${hex().slice(0, 5).toUpperCase()}`, user_id: u.id, customer_name: u.name, customer_email: u.email, items: [item], shipping_address: { ...a }, subtotal: q.price, delivery_charge: q.delivery_charge, total: q.price + q.delivery_charge, currency: 'INR', payment: { method: 'upi', status: 'pending', reference: null, submitted_at: null, paid_at: null }, payment_due_at: new Date(Date.now() + db.settings.payment_window_hours * 36e5).toISOString(), custom_request_id: r.id, status: 'pending', status_history: [{ status: 'pending', at: now(), note: `Quote accepted (${r.request_number})`, by: 'customer' }], customer_note: (b.note || '').trim() || `Custom request ${r.request_number}`, cancel_reason: null, created_at: now(), updated_at: now() }
  db.orders.push(o); cEv(r, 'accepted', 'customer', 'Quote accepted'); r.order_id = o.id
  return [201, oOut(o)]
})
on('GET', '/admin/custom-requests', (_, { q }) => {
  adminU(); let l = [...db.customs]
  if (q.status) l = l.filter((r) => r.status === q.status)
  if (q.q) l = l.filter((r) => ci(r.request_number, q.q) || ci(r.item, q.q) || ci(r.customer_name, q.q) || ci(r.customer_email, q.q))
  const r = page(l.sort((a, b) => b.created_at.localeCompare(a.created_at)), q, 20); r.items = r.items.map(crOut); return r
})
on('GET', '/admin/custom-requests/([^/]+)', ([id]) => { adminU(); return crOut(anyReq(id)) })
on('POST', '/admin/custom-requests/([^/]+)/quote', ([id], { body: b }) => {
  adminU(); const r = anyReq(id)
  if (!(b.price > 0)) throw new HttpError(422, 'price: Input should be greater than 0')
  if (b.delivery_charge < 0) throw new HttpError(422, 'delivery_charge: Input should be greater than or equal to 0')
  needOpen(r); r.quote = { price: b.price, delivery_charge: b.delivery_charge || 0, note: (b.note || '').trim() || null, ready_in_days: b.ready_in_days || null, quoted_at: now() }
  cEv(r, 'quoted', 'admin', 'Quote sent'); return crOut(r)
})
on('POST', '/admin/custom-requests/([^/]+)/reject', ([id], { body: b }) => { adminU(); const r = anyReq(id); needOpen(r); r.reject_reason = (b.reason || '').trim() || null; cEv(r, 'rejected', 'admin', b.reason || "The store can't make this one"); return crOut(r) })
// customers
const cStats = (u) => { const os = db.orders.filter((o) => o.user_id === u.id && stat(o)); return { order_count: os.length, total_spent: os.reduce((a, o) => a + o.total, 0), last_order_at: os.length ? os.map((o) => o.created_at).sort().at(-1) : null } }
const cRow = (u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, created_at: u.created_at, ...cStats(u) })
on('GET', '/admin/customers', (_, { q }) => { adminU(); let l = db.users.filter((u) => u.role === 'customer'); if (q.q) l = l.filter((u) => ci(u.name, q.q) || ci(u.email, q.q) || ci(u.phone, q.q)); const r = page(l.sort((a, b) => b.created_at.localeCompare(a.created_at)), q, 20); r.items = r.items.map(cRow); return r })
on('GET', '/admin/customers/([^/]+)', ([id]) => { adminU(); const u = db.users.find((x) => x.id === id && x.role === 'customer'); if (!u) throw notFound('Customer not found'); return { ...cRow(u), addresses: u.addresses, orders: db.orders.filter((o) => o.user_id === u.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(oSum) } })
// settings
on('GET', '/admin/settings', () => { adminU(); return db.settings })
on('PUT', '/admin/credentials', (_, { body: b }) => {
  const u = adminU()
  if (u.password !== b.current_password) throw bad('Current password is incorrect')
  if (!b.new_email && !b.new_password) throw new HttpError(422, 'Enter a new email, a new password, or both')
  if (b.new_password) strong(b.new_password)
  if (b.new_email) { const e = String(b.new_email).trim().toLowerCase(); if (db.users.some((x) => x.email === e && x.id !== u.id)) throw new HttpError(409, 'That email is already used by another account'); u.email = e }
  if (b.new_password) u.password = b.new_password
  db.session = null
  return { message: 'Sign-in details updated. Please sign in again.' }
})
on('PUT', '/admin/settings', (_, { body: b }) => {
  adminU(); if (!b.business_name || b.business_name.trim().length < 2) throw new HttpError(422, 'business_name: String should have at least 2 characters')
  if (b.delivery_charge < 0) throw new HttpError(422, 'delivery_charge: Input should be greater than or equal to 0')
  if (b.upi_id && !/^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9]{1,30}$/.test(b.upi_id)) throw new HttpError(422, 'upi_id: Enter a valid UPI ID, like name@bank')
  if ((b.hero_product_ids || []).length > 3) throw new HttpError(422, 'hero_product_ids: List should have at most 3 items')
  db.settings = { ...db.settings, ...b }; return db.settings
})

// ------------------------------------------------------------------ fetch shim
export function installMockApi() {
  const realFetch = window.fetch.bind(window)
  window.fetch = async (input, init = {}) => {
    const raw = typeof input === 'string' ? input : input.url
    const u = new URL(raw, 'http://localhost')
    if (!u.pathname.startsWith('/api/')) return realFetch(input, init)
    const path = u.pathname.slice(4), method = (init.method || 'GET').toUpperCase()
    const q = Object.fromEntries(u.searchParams)
    await new Promise((r) => setTimeout(r, 80 + Math.random() * 120))   // feel like a network call
    try {
      for (const [m, re, fn] of R) {
        if (m !== method) continue
        const hit = re.exec(path); if (!hit) continue
        const isForm = init.body instanceof FormData
        const out = await fn(hit.slice(1), { q, body: !isForm && init.body ? JSON.parse(init.body) : {}, form: isForm ? init.body : null })
        const [status, data] = Array.isArray(out) && typeof out[0] === 'number' ? out : [200, out]
        if (method !== 'GET') persist()
        return new Response(status === 204 ? null : JSON.stringify(structuredClone(data)), { status, headers: { 'Content-Type': 'application/json' } })
      }
      throw notFound('Not found')
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500
      if (!(e instanceof HttpError)) console.error(e)
      return new Response(JSON.stringify({ error: { status, message: e.message, details: null } }), { status, headers: { 'Content-Type': 'application/json' } })
    }
  }
}
