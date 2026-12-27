import { Plus } from 'lucide-react'
import { useState } from 'react'
import { ErrorNote, Field, Modal, PageLoader, Spinner, useLoad } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { PageHead, Row, Table, Thead } from './kit'

export default function Categories() {
  const { toast } = useApp()
  const { data, loading, error, reload } = useLoad(() => api.get('/admin/categories'))
  const [edit, setEdit] = useState(undefined)
  const [f, setF] = useState({ name: '', description: '', sort_order: 0, is_active: true })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const open = (c) => { setEdit(c); setErr(''); setF(c ? { name: c.name, description: c.description || '', sort_order: c.sort_order, is_active: c.is_active } : { name: '', description: '', sort_order: 0, is_active: true }) }
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    const body = { ...f, description: f.description.trim() || null, sort_order: Number(f.sort_order) || 0 }
    try { edit ? await api.patch(`/admin/categories/${edit.id}`, body) : await api.post('/admin/categories', body); toast('Category saved.'); setEdit(undefined); reload() }
    catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const remove = async (c) => {
    if (!window.confirm(`Delete the category "${c.name}"?`)) return
    try { await api.del(`/admin/categories/${c.id}`); toast('Category deleted.'); reload() } catch (x) { toast(x.message, 'err') }
  }

  return (
    <>
      <PageHead title="Categories" sub="How your pieces are grouped in the shop."><button className="btn-primary btn-sm" onClick={() => open(null)}><Plus className="h-4 w-4" /> New category</button></PageHead>
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !data ? <PageLoader /> : data && (data.length === 0 ? <p className="panel p-8 text-center text-cocoa-500">No categories yet. Add one so customers can browse by kind.</p> : (
        <Table>
          <Thead cols={['Name', 'Products', 'Order', 'Shop', '']} />
          <tbody>{data.map((c) => (
            <Row key={c.id}><td className="td"><p className="font-medium">{c.name}</p>{c.description && <p className="max-w-md truncate text-xs text-cocoa-300">{c.description}</p>}</td><td className="td">{c.product_count}</td><td className="td">{c.sort_order}</td>
              <td className="td"><span className={`chip ${c.is_active ? 'bg-sage-100 text-sage-800' : 'bg-cocoa/10 text-cocoa-500'}`}>{c.is_active ? 'Visible' : 'Hidden'}</span></td>
              <td className="td whitespace-nowrap text-right"><button className="link mr-4 text-sm" onClick={() => open(c)}>Edit</button><button className="text-sm text-cocoa-500 hover:text-blush-600" onClick={() => remove(c)}>Delete</button></td></Row>
          ))}</tbody>
        </Table>
      ))}
      <Modal open={edit !== undefined} onClose={() => setEdit(undefined)} title={edit ? 'Edit category' : 'New category'}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Name"><input required minLength={2} maxLength={60} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Description (optional)"><textarea rows={3} maxLength={500} className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Field label="Display order" hint="Smaller numbers come first."><input type="number" className="input" value={f.sort_order} onChange={(e) => setF({ ...f, sort_order: e.target.value })} /></Field>
          <label className="flex items-center gap-3 text-[15px]"><input type="checkbox" className="h-4 w-4 accent-[#D93A22]" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Visible in the shop</label>
          <ErrorNote>{err}</ErrorNote>
          <button className="btn-primary" disabled={busy}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Save category'}</button>
        </form>
      </Modal>
    </>
  )
}
