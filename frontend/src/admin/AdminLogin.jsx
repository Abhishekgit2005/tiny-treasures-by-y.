import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ErrorNote, Field, Spinner, Toasts } from '../components/ui'
import { PasswordInput } from '../pages/Auth'
import { useApp } from '../context/AppContext'
import { LOGO_FULL } from '../lib/brand'

export default function AdminLogin() {
  const { adminLogin, user, ready } = useApp()
  const nav = useNavigate()
  const [f, setF] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  document.title = 'Owner sign in | Tiny Treasures by Y'
  if (ready && user?.role === 'admin') return <Navigate to="/admin" replace />
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await adminLogin(f.email.trim(), f.password); nav('/admin', { replace: true }) } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-sky p-5">
      <div className="card w-full max-w-md p-8 sm:p-10">
        <img src={LOGO_FULL} alt="Tiny Treasures by Y" className="mx-auto h-36" />
        <h1 className="mt-6 text-center text-3xl">Store owner sign in</h1>
        <form onSubmit={submit} className="mt-7 space-y-5">
          <Field label="Email"><input required type="email" className="input" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Password"><PasswordInput required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          {import.meta.env.VITE_DEMO && <button type="button" className="w-full rounded-xl border-2 border-dashed border-ink bg-gold-200 p-2.5 text-sm font-bold" onClick={() => setF({ email: 'owner@demo.com', password: 'demo1234' })}>Preview only: fill in the owner login</button>}
          <ErrorNote>{error}</ErrorNote>
          <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Sign in'}</button>
        </form>
      </div>
      <Toasts />
    </div>
  )
}
