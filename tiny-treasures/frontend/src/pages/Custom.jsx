import { ImagePlus, MessageCircle, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import DocViewer from '../components/DocViewer'
import { AddressForm, AddressText } from '../components/Address'
import { CustomChip, Empty, ErrorNote, Field, Modal, PageLoader, Pagination, Spinner, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { EXTRAS, EXTRAS_NOTE, GROUPS } from '../data/pricelist'
import { priceListPages, priceListPdf } from '../data/docs'
import { api } from '../lib/api'
import { dateOnly, dateTime, money } from '../lib/format'
import { useTitle } from '../lib/useTitle'

const rupees = (n) => '₹' + new Intl.NumberFormat('en-IN').format(n)
export const waLink = (store, text) => store?.social_links?.whatsapp ? `https://wa.me/${String(store.social_links.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(text)}` : null

function Steps() {
  const steps = [
    ['Tell us your idea', 'Pick an item, a size, colours or a name. Add photos if you have them.'],
    ['We send a price', 'The studio looks at your request and sends a final price and a ready date.'],
    ['Accept and pay by UPI', 'Happy with it? Accept, choose your address and pay online.'],
    ['We make it', 'Your piece is made by hand and shipped to you.'],
  ]
  return (
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map(([t, d], i) => (
        <li key={t} className="rounded-2xl border-2 border-ink bg-ivory-50 p-5 shadow-pop-sm">
          <span className="sticker h-9 w-9 bg-gold text-lg">{i + 1}</span>
          <h3 className="mt-3 text-xl">{t}</h3>
          <p className="mt-1 text-sm font-semibold leading-relaxed text-cocoa-500">{d}</p>
        </li>
      ))}
    </ol>
  )
}

function RequestForm({ onDone }) {
  const { user, store, toast } = useApp()
  const [group, setGroup] = useState(GROUPS[0].name)
  const [item, setItem] = useState(GROUPS[0].items[0].item)
  const [size, setSize] = useState('')
  const [extras, setExtras] = useState([])
  const [f, setF] = useState({ details: '', budget: '', needed_by: '', phone: user?.phone || '' })
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const g = GROUPS.find((x) => x.name === group)
  const it = g.items.find((x) => x.item === item) || g.items[0]
  const sizeRow = it.sizes.find((s) => s.size === size)
  const estimate = useMemo(() => {
    if (!sizeRow) return null
    return sizeRow.price + extras.reduce((t, n) => t + (EXTRAS.find((e) => e[0] === n)?.[1] || 0), 0)
  }, [sizeRow, extras])
  useEffect(() => { setItem(g.items[0].item) }, [group]) // eslint-disable-line
  useEffect(() => { setSize(''); }, [item])
  const previews = useMemo(() => files.map((x) => URL.createObjectURL(x)), [files])
  useEffect(() => () => previews.forEach(URL.revokeObjectURL), [previews])

  const toggle = (n) => setExtras((e) => (e.includes(n) ? e.filter((x) => x !== n) : [...e, n]))
  const pick = (e) => {
    const next = [...files, ...Array.from(e.target.files || [])].slice(0, 4)
    e.target.value = ''
    if (next.some((x) => x.size > 5 * 1024 * 1024)) { setErr('Each photo must be under 5 MB.'); return }
    setErr(''); setFiles(next)
  }
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    const fd = new FormData()
    fd.append('category', group); fd.append('item', item)
    if (size) fd.append('size', size)
    extras.forEach((x) => fd.append('options', x))
    fd.append('details', f.details.trim())
    if (f.budget) fd.append('budget', String(Math.round(Number(f.budget) * 100)))
    if (f.needed_by) fd.append('needed_by', f.needed_by)
    if (f.phone.trim()) fd.append('phone', f.phone.trim())
    files.forEach((x) => fd.append('images', x))
    try { const r = await api.upload('/custom-requests', fd); toast('Request sent.'); onDone(r) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="panel space-y-5 p-5 sm:p-7">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="What kind of piece?"><select className="input" value={group} onChange={(e) => setGroup(e.target.value)}>{GROUPS.map((x) => <option key={x.name}>{x.name}</option>)}</select></Field>
        <Field label="Which item?"><select className="input" value={item} onChange={(e) => setItem(e.target.value)}>{g.items.map((x) => <option key={x.item}>{x.item}</option>)}</select></Field>
      </div>
      {it.sizes.length > 0 ? (
        <Field label="Size" hint="Starting price from the price list. Your final price is quoted by the studio."><select className="input" value={size} onChange={(e) => setSize(e.target.value)}><option value="">Choose a size</option>{it.sizes.map((s) => <option key={s.size} value={s.size}>{s.size}, from {rupees(s.price)}</option>)}</select></Field>
      ) : (
        <Field label="Size or approximate dimensions" hint="This piece is priced after we see your idea."><input className="input" maxLength={80} value={size} onChange={(e) => setSize(e.target.value)} placeholder="For example: about 6 inches tall" /></Field>
      )}
      <fieldset>
        <legend className="label">Extras</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {EXTRAS.map(([n, p]) => (
            <label key={n} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 border-ink px-3 py-2.5 text-[15px] font-bold ${extras.includes(n) ? 'bg-gold-200 shadow-pop-sm' : 'bg-white'}`}>
              <input type="checkbox" className="h-4 w-4 accent-tomato" checked={extras.includes(n)} onChange={() => toggle(n)} /> {n} <span className="ml-auto text-cocoa-500">+{rupees(p)}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-cocoa-300">{EXTRAS_NOTE}</p>
      </fieldset>
      {estimate != null && <p className="rounded-xl border-2 border-ink bg-sage-100 px-4 py-3 font-bold">Estimate from {rupees(estimate)}. Delivery is extra. The studio confirms the final price.</p>}
      <Field label="Describe your idea" hint="Names to write, favourite colours, theme, who it is for."><textarea required minLength={5} maxLength={2000} className="input min-h-[120px]" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></Field>
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Your budget in rupees (optional)"><input className="input" type="number" min="0" inputMode="numeric" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} /></Field>
        <Field label="Needed by (optional)"><input className="input" type="date" value={f.needed_by} onChange={(e) => setF({ ...f, needed_by: e.target.value })} /></Field>
        <Field label="Phone"><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <div>
        <span className="label">Reference photos (up to 4)</span>
        <div className="flex flex-wrap gap-3">
          {previews.map((src, i) => (
            <div key={src} className="relative h-24 w-24 overflow-hidden rounded-xl border-2 border-ink"><img src={src} alt={`Reference ${i + 1}`} className="h-full w-full object-cover" /><button type="button" aria-label="Remove photo" className="absolute right-1 top-1 rounded-full border-2 border-ink bg-ivory-50 p-0.5" onClick={() => setFiles(files.filter((_, k) => k !== i))}><X className="h-3 w-3" /></button></div>
          ))}
          {files.length < 4 && <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-ink text-xs font-bold text-cocoa-500 hover:bg-gold-200"><ImagePlus className="h-5 w-5" /> Add photo<input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={pick} /></label>}
        </div>
      </div>
      <ErrorNote>{err}</ErrorNote>
      <button className="btn-primary w-full sm:w-auto" disabled={busy || (it.sizes.length > 0 && !size)}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Send my request'}</button>
      {store?.social_links?.whatsapp && <p className="text-sm text-cocoa-500">Prefer to chat first? <a className="link" target="_blank" rel="noreferrer" href={waLink(store, 'Hi Tiny Treasures! I would like to order a custom piece.')}>Message us on WhatsApp</a>.</p>}
    </form>
  )
}

export function CustomPage() {
  useTitle('Custom orders')
  const { user, store } = useApp()
  const nav = useNavigate()
  return (
    <div>
      <section className="band checker">
        <div className="container-x py-12 sm:py-16">
          <p className="eyebrow">Made just for you</p>
          <h1 className="mt-3 max-w-3xl text-5xl sm:text-7xl">Custom orders<span className="text-tomato">.</span></h1>
          <p className="mt-5 max-w-2xl text-lg font-semibold leading-relaxed text-cocoa-500">Most of our pieces can be made with a name, your favourite colours, or your own idea. Send a request, get a price, and pay online only when you are happy.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#request" className="btn-primary">Start a request</a>
            <a href="#price-list" className="btn-ghost">See the price list</a>
            <Link to="/catalog" className="btn-gold">What can we make?</Link>
          </div>
        </div>
      </section>
      <div className="container-x space-y-16 py-12 sm:py-16">
        <Steps />
        <section id="request" className="scroll-mt-28">
          <h2 className="text-4xl sm:text-5xl">Your request</h2>
          <div className="mt-6 max-w-3xl">
            {user?.role === 'customer' ? <RequestForm onDone={(r) => nav(`/custom/${r.id}`)} /> : (
              <div className="panel p-7">
                <p className="text-lg font-semibold">Please sign in so we can send you the price and keep your request in one place.</p>
                <div className="mt-5 flex flex-wrap gap-3"><Link to="/login" state={{ from: '/custom' }} className="btn-primary">Sign in</Link><Link to="/register" className="btn-ghost">Create an account</Link></div>
                {store?.social_links?.whatsapp && <p className="mt-5 text-sm text-cocoa-500">Or <a className="link" target="_blank" rel="noreferrer" href={waLink(store, 'Hi Tiny Treasures! I would like to order a custom piece.')}>message us on WhatsApp</a>.</p>}
              </div>
            )}
          </div>
        </section>
        <section id="price-list" className="scroll-mt-28">
          <h2 className="text-4xl sm:text-5xl">Price list</h2>
          <p className="mt-3 max-w-2xl font-semibold text-cocoa-500">Read it here, or download the PDF to keep. These are starting prices. Add-ons and complex designs are quoted by the studio.</p>
          <div className="mt-6"><DocViewer title="Tiny Treasures price list" pages={priceListPages} pdf={priceListPdf} filename="Tiny-Treasures-Price-List.pdf" cols="sm:grid-cols-2 lg:grid-cols-5" /></div>
        </section>
      </div>
    </div>
  )
}

export function CustomList() {
  const [page, setPage] = useState(1)
  const { data, loading, error } = useLoad(() => api.get('/custom-requests', { page, page_size: 8 }), [page])
  if (loading && !data) return <PageLoader />
  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!data.items.length) return <Empty title="No custom requests yet" action={<Link to="/custom" className="btn-primary">Start a custom order</Link>}>Ask for a piece made your way and we will send you a price.</Empty>
  return (
    <>
      <ul className="divide-y divide-ink/15 border-y border-ink">
        {data.items.map((r) => (
          <li key={r.id}>
            <Link to={`/custom/${r.id}`} className="grid gap-2 py-5 hover:bg-ivory-200/50 sm:grid-cols-[1.4fr_1fr_auto] sm:items-center sm:gap-6 sm:px-3">
              <div><p className="font-display text-2xl">{r.item}</p><p className="text-sm text-cocoa-300">{r.request_number} · {dateOnly(r.created_at)}</p></div>
              <div><CustomChip status={r.status} /></div>
              <p className="font-medium sm:text-right">{r.quote ? money(r.quote.total) : 'Awaiting price'}</p>
            </Link>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} pages={data.pages} onPage={setPage} />
    </>
  )
}

export function CustomRequestPage() {
  const { id } = useParams()
  const { user, setUser, toast, store } = useApp()
  const nav = useNavigate()
  const { data: r, loading, error, reload } = useLoad(() => api.get(`/custom-requests/${id}`), [id])
  const [accepting, setAccepting] = useState(false)
  const [sel, setSel] = useState('')
  const [note, setNote] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState('')
  useTitle(r ? `Request ${r.request_number}` : 'Custom request')
  useEffect(() => { if (!sel && user?.addresses?.length) setSel((user.addresses.find((a) => a.is_default) || user.addresses[0]).id) }, [user, sel])
  if (loading && !r) return <PageLoader />
  if (error || !r) return <div className="container-x py-16"><ErrorNote>{error || 'Request not found'}</ErrorNote></div>

  const run = async (key, fn, ok) => { setBusy(key); try { await fn(); if (ok) toast(ok); reload() } catch (e) { toast(e.message, 'err') } finally { setBusy('') } }
  const accept = async () => {
    setBusy('accept')
    try { const o = await api.post(`/custom-requests/${r.id}/accept`, { address_id: sel, note: note.trim() || undefined }); nav(`/orders/${o.id}/confirmation`) }
    catch (e) { toast(e.message, 'err'); setBusy('') }
  }
  const q = r.quote
  const wa = waLink(store, `Hi Tiny Treasures! About my custom request ${r.request_number} (${r.item}).`)
  return (
    <div className="container-x py-12 sm:py-16">
      <Link to="/account?tab=custom" className="link text-sm">All custom requests</Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-4xl sm:text-5xl">{r.item}</h1><p className="mt-1 text-cocoa-500">{r.request_number} · sent {dateTime(r.created_at)}</p></div>
        <CustomChip status={r.status} />
      </div>
      <div className="mt-10 grid items-start gap-10 lg:grid-cols-2">
        <section className="panel space-y-4 p-6">
          <h2 className="text-3xl">Your request</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[15px]">
            <dt className="text-cocoa-300">Kind</dt><dd>{r.category}</dd>
            {r.size && <><dt className="text-cocoa-300">Size</dt><dd>{r.size}</dd></>}
            {r.options.length > 0 && <><dt className="text-cocoa-300">Extras</dt><dd>{r.options.join(', ')}</dd></>}
            {r.budget && <><dt className="text-cocoa-300">Budget</dt><dd>{money(r.budget)}</dd></>}
            {r.needed_by && <><dt className="text-cocoa-300">Needed by</dt><dd>{r.needed_by}</dd></>}
          </dl>
          <p className="keyline whitespace-pre-line pt-4 text-cocoa-500">{r.details}</p>
          {r.reference_images.length > 0 && <div className="flex flex-wrap gap-3">{r.reference_images.map((im) => <a key={im.public_id} href={im.url} target="_blank" rel="noreferrer"><img src={im.url} alt="Reference" className="h-24 w-24 rounded-xl border-2 border-ink object-cover" /></a>)}</div>}
        </section>
        <div className="space-y-6">
          {r.status === 'submitted' && (
            <section className="panel bg-sky-100 p-6"><h2 className="text-2xl">We are looking at it</h2><p className="mt-2 text-cocoa-500">The studio will send you a price soon. You can also check back here any time.</p>
              <div className="mt-4 flex flex-wrap gap-3"><button className="btn-danger btn-sm" disabled={!!busy} onClick={() => confirm('Withdraw this request?') && run('w', () => api.post(`/custom-requests/${r.id}/withdraw`), 'Request withdrawn.')}>Withdraw request</button>{wa && <a className="btn-ghost btn-sm" href={wa} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> WhatsApp us</a>}</div></section>
          )}
          {r.status === 'quoted' && q && (
            <section className="panel overflow-hidden"><div className="border-b-2 border-ink bg-gold px-6 py-3"><h2 className="text-2xl">Your quote</h2></div>
              <div className="space-y-4 p-6">
                <dl className="space-y-2 text-[15px]">
                  <div className="flex justify-between"><dt className="text-cocoa-500">Piece</dt><dd>{money(q.price)}</dd></div>
                  <div className="flex justify-between"><dt className="text-cocoa-500">Delivery</dt><dd>{q.delivery_charge ? money(q.delivery_charge) : 'Free'}</dd></div>
                  <div className="keyline flex justify-between pt-3 text-lg font-extrabold"><dt>Total</dt><dd>{money(q.total)}</dd></div>
                </dl>
                {q.ready_in_days && <p className="text-sm font-bold">Ready in about {q.ready_in_days} days after payment.</p>}
                {q.note && <p className="rounded-xl border-2 border-ink bg-white p-3 text-sm text-cocoa-500">{q.note}</p>}
                <div className="flex flex-wrap gap-3"><button className="btn-primary" onClick={() => setAccepting(true)}>Accept and pay</button><button className="btn-ghost" disabled={!!busy} onClick={() => confirm('Decline this quote?') && run('d', () => api.post(`/custom-requests/${r.id}/decline`), 'Quote declined.')}>Decline</button>{wa && <a className="btn-ghost" href={wa} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> Ask a question</a>}</div>
              </div></section>
          )}
          {r.status === 'accepted' && <section className="panel bg-sage-100 p-6"><h2 className="text-2xl">Accepted</h2><p className="mt-2 text-cocoa-500">Your order has been created. Pay by UPI so we can start making it.</p>{r.order_id && <Link to={`/orders/${r.order_id}`} className="btn-primary mt-4">Go to my order</Link>}</section>}
          {r.status === 'rejected' && <section className="panel bg-blush-100 p-6"><h2 className="text-2xl">We cannot make this one</h2><p className="mt-2 text-cocoa-500">{r.reject_reason || 'Sorry about that. Try changing the idea a little, or ask us on WhatsApp.'}</p><Link to="/custom" className="btn-primary mt-4">Start a new request</Link></section>}
          {['declined', 'withdrawn'].includes(r.status) && <section className="panel p-6"><p className="text-cocoa-500">This request is closed.</p><Link to="/custom" className="btn-primary mt-4">Start a new request</Link></section>}
          <section className="panel p-6"><h2 className="text-2xl">Progress</h2><ul className="mt-3 space-y-2 text-sm">{r.history.map((h, i) => <li key={i} className="flex justify-between gap-3"><span className="font-bold">{({ submitted: 'Request sent', quoted: 'Quote sent', accepted: 'Quote accepted', declined: 'Quote declined', rejected: 'Could not be made', withdrawn: 'Withdrawn' })[h.status] || h.status}</span><span className="text-cocoa-300">{dateTime(h.at)}</span></li>)}</ul></section>
        </div>
      </div>
      <Modal open={accepting} onClose={() => setAccepting(false)} title="Where should we send it?">
        <div className="space-y-3">
          {(user?.addresses || []).map((a) => (
            <label key={a.id} className={`block cursor-pointer rounded-2xl border-2 border-ink p-4 ${sel === a.id ? 'bg-gold-200 shadow-pop-sm' : 'bg-ivory-50'}`}><input type="radio" name="addr" className="sr-only" checked={sel === a.id} onChange={() => setSel(a.id)} /><div className="font-bold">{a.label}</div><AddressText a={a} /></label>
          ))}
          <button type="button" className="w-full rounded-2xl border-2 border-dashed border-ink p-3 font-bold text-cocoa-500 hover:bg-gold-200" onClick={() => { setAccepting(false); setAdding(true) }}>Add a new address</button>
        </div>
        <Field label="Note (optional)" className="mt-4"><input className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {q && <p className="mt-4 font-extrabold">Total to pay: {money(q.total)}</p>}
        <button className="btn-primary mt-4 w-full" disabled={!sel || busy === 'accept'} onClick={accept}>{busy === 'accept' ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Accept quote and continue to payment'}</button>
      </Modal>
      <Modal open={adding} onClose={() => setAdding(false)} title="New delivery address">
        <AddressForm defaults={{ full_name: user.name, phone: user.phone || '' }} onCancel={() => setAdding(false)} onSaved={async (addr) => { setUser(await api.get('/auth/me')); setSel(addr.id); setAdding(false); setAccepting(true) }} />
      </Modal>
    </div>
  )
}
