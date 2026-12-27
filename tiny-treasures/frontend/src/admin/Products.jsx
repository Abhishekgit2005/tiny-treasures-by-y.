import { ArrowLeft, ArrowRight, ImagePlus, Plus, Trash2, Star } from 'lucide-react'
import { useRef, useState } from 'react'
import { Availability, ErrorNote, Field, Modal, PageLoader, Pagination, Spinner, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { money, toPaise, toRupees } from '../lib/format'
import { PageHead, Row, SearchBox, Table, Thead, Thumb, useDebounced } from './kit'

const BLANK = { name: '', description: '', category_id: '', price: '', compare_at_price: '', stock: '0', low_stock_threshold: '5', sku: '', tags: '', is_featured: false, is_active: true, variants: [] }

function toForm(p) {
  return {
    name: p.name, description: p.description, category_id: p.category?.id || '', price: toRupees(p.price), compare_at_price: toRupees(p.compare_at_price),
    stock: String(p.stock), low_stock_threshold: String(p.low_stock_threshold), sku: p.sku || '', tags: p.tags.join(', '),
    is_featured: p.is_featured, is_active: p.is_active, variants: p.variants.map((v) => ({ id: v.id, name: v.name, adj: toRupees(v.price_adjustment) || '0' })),
  }
}

function ImageManager({ product, onChange }) {
  const { toast } = useApp()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const run = async (fn, okMsg) => {
    setBusy(true)
    try { onChange(await fn()); okMsg && toast(okMsg) } catch (e) { toast(e.message, 'err') } finally { setBusy(false) }
  }
  const upload = (files) => {
    if (!files.length) return
    const fd = new FormData()
    ;[...files].forEach((f) => fd.append('files', f))
    run(() => api.upload(`/admin/products/${product.id}/images`, fd), `${files.length} ${files.length === 1 ? 'photo' : 'photos'} uploaded.`)
    input.current.value = ''
  }
  const move = (i, d) => {
    const ids = product.images.map((x) => x.public_id)
    ;[ids[i], ids[i + d]] = [ids[i + d], ids[i]]
    run(() => api.put(`/admin/products/${product.id}/images/order`, { public_ids: ids }))
  }
  return (
    <div>
      <div className="flex flex-wrap gap-4">
        {product.images.map((im, i) => (
          <div key={im.public_id} className="w-28">
            <div className="arch relative aspect-[3/4] overflow-hidden bg-blush-100"><img src={im.url} alt="" className="h-full w-full object-cover" />{i === 0 && <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-cocoa-900/70 py-1 text-xs text-ivory"><Star className="h-3 w-3" /> Cover</span>}</div>
            <div className="mt-1.5 flex items-center justify-between">
              <button type="button" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label="Move earlier" className="p-1 text-cocoa-500 hover:text-cocoa disabled:opacity-30"><ArrowLeft className="h-4 w-4" /></button>
              <button type="button" disabled={busy} onClick={() => window.confirm('Delete this photo?') && run(() => api.del(`/admin/products/${product.id}/images`, { public_id: im.public_id }), 'Photo deleted.')} aria-label="Delete photo" className="p-1 text-cocoa-500 hover:text-blush-600"><Trash2 className="h-4 w-4" /></button>
              <button type="button" disabled={busy || i === product.images.length - 1} onClick={() => move(i, 1)} aria-label="Move later" className="p-1 text-cocoa-500 hover:text-cocoa disabled:opacity-30"><ArrowRight className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
        <button type="button" disabled={busy} onClick={() => input.current.click()} className="flex aspect-[3/4] w-28 flex-col items-center justify-center gap-2 border border-dashed border-cocoa/30 text-sm text-cocoa-500 hover:border-gold hover:text-cocoa">
          {busy ? <Spinner className="h-5 w-5" /> : <><ImagePlus className="h-6 w-6" /> Add photos</>}
        </button>
      </div>
      <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => upload(e.target.files)} />
      <p className="mt-3 text-xs text-cocoa-300">JPEG, PNG or WebP, up to 5 MB each. The first photo is the cover. Photos are stored on Cloudinary.</p>
    </div>
  )
}

function ProductForm({ product: initial, categories, onClose, onSaved }) {
  const { toast } = useApp()
  const [product, setProduct] = useState(initial)
  const [f, setF] = useState(initial ? toForm(initial) : BLANK)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const setVariant = (i, patch) => setF({ ...f, variants: f.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) })

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    const body = {
      name: f.name, description: f.description, price: toPaise(f.price), stock: parseInt(f.stock || '0', 10), low_stock_threshold: parseInt(f.low_stock_threshold || '0', 10),
      sku: f.sku.trim() || null, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean), is_featured: f.is_featured, is_active: f.is_active,
      variants: f.variants.filter((v) => v.name.trim()).map((v) => ({ id: v.id || null, name: v.name, price_adjustment: toPaise(v.adj) })),
    }
    try {
      let saved
      if (product) {
        Object.assign(body, {
          category_id: f.category_id || null, clear_category: !f.category_id,
          compare_at_price: f.compare_at_price ? toPaise(f.compare_at_price) : null, clear_compare_at_price: !f.compare_at_price,
        })
        if (!body.category_id) delete body.category_id
        if (body.compare_at_price == null) delete body.compare_at_price
        saved = await api.patch(`/admin/products/${product.id}`, body)
        toast('Product saved.'); onSaved(); onClose()
      } else {
        saved = await api.post('/admin/products', { ...body, category_id: f.category_id || null, compare_at_price: f.compare_at_price ? toPaise(f.compare_at_price) : null })
        setProduct(saved); setF(toForm(saved)); onSaved()
        toast('Product created. You can add photos now.')
      }
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2"><input required minLength={2} maxLength={140} className="input" value={f.name} onChange={set('name')} /></Field>
        <Field label="Description" className="sm:col-span-2"><textarea rows={4} maxLength={5000} className="input" value={f.description} onChange={set('description')} /></Field>
        <Field label="Category"><select className="input" value={f.category_id} onChange={set('category_id')}><option value="">No category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Reference code (optional)"><input className="input" maxLength={40} value={f.sku} onChange={set('sku')} /></Field>
        <Field label="Price (₹)"><input required inputMode="decimal" pattern="[0-9]*\.?[0-9]{0,2}" className="input" value={f.price} onChange={set('price')} /></Field>
        <Field label="Original price (₹), shown struck through" hint="Leave empty if not on offer."><input inputMode="decimal" pattern="[0-9]*\.?[0-9]{0,2}" className="input" value={f.compare_at_price} onChange={set('compare_at_price')} /></Field>
        <Field label="Stock"><input required type="number" min="0" className="input" value={f.stock} onChange={set('stock')} /></Field>
        <Field label="Warn me when stock is at or below"><input required type="number" min="0" className="input" value={f.low_stock_threshold} onChange={set('low_stock_threshold')} /></Field>
        <Field label="Tags, separated by commas" className="sm:col-span-2"><input className="input" value={f.tags} onChange={set('tags')} placeholder="floral, gift, frame" /></Field>
      </div>

      <fieldset>
        <legend className="label">Options (size, colour, finish)</legend>
        {f.variants.length === 0 && <p className="mb-2 text-sm text-cocoa-300">No options. Customers buy the product as it is.</p>}
        <div className="space-y-2">
          {f.variants.map((v, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label="Option name" className="input" placeholder="e.g. A5, Oak frame" value={v.name} onChange={(e) => setVariant(i, { name: e.target.value })} />
              <input aria-label="Price difference in rupees" className="input w-32" inputMode="decimal" placeholder="+ ₹" value={v.adj} onChange={(e) => setVariant(i, { adj: e.target.value })} />
              <button type="button" className="p-2 text-cocoa-500 hover:text-blush-600" aria-label="Remove option" onClick={() => setF({ ...f, variants: f.variants.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
        <button type="button" className="link mt-2 text-sm" onClick={() => setF({ ...f, variants: [...f.variants, { id: null, name: '', adj: '0' }] })}>Add an option</button>
      </fieldset>

      <div className="flex flex-wrap gap-6 text-[15px]">
        <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-[#D93A22]" checked={f.is_active} onChange={set('is_active')} /> Visible in the shop</label>
        <label className="flex items-center gap-3"><input type="checkbox" className="h-4 w-4 accent-[#D93A22]" checked={f.is_featured} onChange={set('is_featured')} /> Studio favourite (shown on the home page)</label>
      </div>

      <div className="keyline pt-5">
        <h3 className="mb-3 text-2xl">Photos</h3>
        {product ? <ImageManager product={product} onChange={(p) => { setProduct(p); onSaved() }} /> : <p className="text-sm text-cocoa-500">Save the product first, then add photos.</p>}
      </div>

      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3">
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : product ? 'Save changes' : 'Create product'}</button>
        <button type="button" className="btn-ghost" onClick={onClose}>{product ? 'Close' : 'Cancel'}</button>
      </div>
    </form>
  )
}

export default function Products() {
  const { toast } = useApp()
  const [q, setQ] = useState('')
  const [state, setState] = useState('all')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const [editing, setEditing] = useState(undefined)
  const cats = useLoad(() => api.get('/admin/categories'))
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/products', { q: dq, state, page, page_size: 15 }), [dq, state, page])

  const remove = async (p) => {
    if (!window.confirm(`Delete "${p.name}" and its photos? This can't be undone.`)) return
    try { await api.del(`/admin/products/${p.id}`); toast('Product deleted.'); reload() } catch (e) { toast(e.message, 'err') }
  }

  return (
    <>
      <PageHead title="Products" sub="Everything on your shelves.">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1) }} placeholder="Search products" />
        <select className="input w-auto" value={state} onChange={(e) => { setState(e.target.value); setPage(1) }} aria-label="Filter products">
          <option value="all">All products</option><option value="active">Visible</option><option value="hidden">Hidden</option><option value="low_stock">Low stock</option><option value="out_of_stock">Sold out</option>
        </select>
        <button className="btn-primary btn-sm" onClick={() => setEditing(null)}><Plus className="h-4 w-4" /> New product</button>
      </PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? <PageLoader /> : data && (
        data.items.length === 0 ? <p className="panel p-8 text-center text-cocoa-500">No products found. Create your first one with “New product”.</p> : (
          <>
            <Table>
              <Thead cols={['Product', 'Category', 'Price', 'Stock', 'Shop', '']} />
              <tbody>{data.items.map((p) => (
                <Row key={p.id}>
                  <td className="td"><div className="flex items-center gap-3"><Thumb src={p.images[0]?.url} /><div className="min-w-0"><p className="font-medium">{p.name}</p><p className="text-xs text-cocoa-300">{p.images.length} {p.images.length === 1 ? 'photo' : 'photos'}{p.variants.length ? `, ${p.variants.length} options` : ''}</p></div></div></td>
                  <td className="td text-cocoa-500">{p.category?.name || 'None'}</td>
                  <td className="td">{money(p.price)}</td>
                  <td className="td"><div>{p.stock}</div><Availability value={p.availability} /></td>
                  <td className="td"><span className={`chip ${p.is_active ? 'bg-sage-100 text-sage-800' : 'bg-cocoa/10 text-cocoa-500'}`}>{p.is_active ? 'Visible' : 'Hidden'}</span>{p.is_featured && <span className="chip ml-1 bg-gold-200 text-gold-800">Favourite</span>}</td>
                  <td className="td whitespace-nowrap text-right"><button className="link mr-4 text-sm" onClick={() => setEditing(p)}>Edit</button><button className="text-sm text-cocoa-500 hover:text-blush-600" onClick={() => remove(p)}>Delete</button></td>
                </Row>
              ))}</tbody>
            </Table>
            <Pagination page={data.page} pages={data.pages} onPage={setPage} />
          </>
        )
      )}
      <Modal open={editing !== undefined} onClose={() => setEditing(undefined)} title={editing ? 'Edit product' : 'New product'} wide>
        {editing !== undefined && <ProductForm key={editing?.id || 'new'} product={editing} categories={cats.data || []} onClose={() => setEditing(undefined)} onSaved={reload} />}
      </Modal>
    </>
  )
}
