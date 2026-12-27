import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ErrorNote, Field, Spinner } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useTitle } from '../lib/useTitle'
import { LOGO_FULL, LOGO_BADGE } from '../lib/brand'
import { Daisy, Sparkle } from '../components/Stickers'

function Shell({ title, sub, children, foot }) {
  return (
    <div className="container-x grid min-h-[70vh] items-center gap-12 py-12 lg:grid-cols-2 lg:py-20">
      <div className="hidden lg:block">
        <div className="card relative mx-auto flex aspect-[4/5] max-w-sm -rotate-2 items-center justify-center bg-gold-200">
          <Daisy className="absolute left-4 top-4 h-16 w-16 rotate-12" /><Sparkle className="absolute bottom-6 right-6 h-12 w-12" fill="#5AA9E6" /><img src={LOGO_FULL} alt="Tiny Treasures by Y" className="w-4/5" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-md">
        <img src={LOGO_BADGE} alt="" className="mb-4 h-14 w-14 object-contain lg:hidden" />
        <h1 className="text-5xl">{title}</h1>
        <p className="mt-2 text-cocoa-500">{sub}</p>
        <div className="mt-8">{children}</div>
        <p className="mt-8 text-[15px] text-cocoa-500">{foot}</p>
      </div>
    </div>
  )
}

function PasswordInput({ value, onChange, autoComplete, ...rest }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input {...rest} type={show ? 'text' : 'password'} className="input pr-11" value={value} onChange={onChange} autoComplete={autoComplete} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-cocoa-300 hover:text-cocoa" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
    </div>
  )
}
export { PasswordInput }

export function LoginPage() {
  useTitle('Sign in')
  const { login, user } = useApp()
  const nav = useNavigate()
  const from = useLocation().state?.from || '/account'
  const [f, setF] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : '/account'} replace />
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await login(f.email.trim(), f.password); nav(from, { replace: true }) } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <Shell title="Welcome back" sub="Sign in to see your cart, orders and saved addresses." foot={<>New here? <Link className="link" to="/register" state={{ from }}>Create an account</Link></>}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Email"><input required type="email" className="input" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password"><PasswordInput required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {import.meta.env.VITE_DEMO && <button type="button" className="w-full rounded-xl border-2 border-dashed border-ink bg-gold-200 p-2.5 text-sm font-bold" onClick={() => setF({ email: 'demo@customer.com', password: 'demo1234' })}>Preview only: fill in the customer login</button>}
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Sign in'}</button>
      </form>
    </Shell>
  )
}

export function RegisterPage() {
  useTitle('Create account')
  const { register, user } = useApp()
  const nav = useNavigate()
  const from = useLocation().state?.from || '/account'
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (user) return <Navigate to="/account" replace />
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    try { await register({ ...f, phone: f.phone.trim() || null }); nav(from, { replace: true }) } catch (err) { setError(err.message); setBusy(false) }
  }
  return (
    <Shell title="Create your account" sub="Save your addresses, check out faster and follow your orders." foot={<>Already have an account? <Link className="link" to="/login" state={{ from }}>Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-5">
        <Field label="Full name"><input required minLength={2} className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input required type="email" className="input" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Phone (optional)"><input className="input" inputMode="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Password" hint="At least 8 characters, with a letter and a number."><PasswordInput required minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner className="h-5 w-5 !text-ivory" /> : 'Create account'}</button>
      </form>
    </Shell>
  )
}
