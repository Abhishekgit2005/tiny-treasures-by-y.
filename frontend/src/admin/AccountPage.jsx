import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ErrorNote, Field, Spinner } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { PasswordInput } from '../pages/Auth'
import { PageHead } from './kit'

export default function AccountPage() {
  const { user, logout, toast } = useApp()
  const nav = useNavigate()
  const [f, setF] = useState({ current_password: '', new_email: '', new_password: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault(); setError('')
    const email = f.new_email.trim()
    if (!email && !f.new_password) return setError('Enter a new email, a new password, or both.')
    if (f.new_password && f.new_password !== f.confirm) return setError('The two new passwords do not match.')
    setBusy(true)
    try {
      await api.put('/admin/credentials', { current_password: f.current_password, new_email: email || null, new_password: f.new_password || null })
      await logout() // every old sign-in has just ended, including this one
      toast('Sign-in details updated. Please sign in with the new details.')
      nav('/admin/login', { replace: true })
    } catch (x) { setError(x.message) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHead title="Sign-in details" sub="Change the email and password used to sign in as the owner." />
      <form onSubmit={submit} className="panel max-w-xl space-y-4 p-6">
        <p className="text-sm text-cocoa-500">Signed in as <b className="text-ink">{user?.email}</b>. Passwords are stored scrambled, so nobody (not even whoever set up the site) can read yours.</p>
        <Field label="Current password"><PasswordInput required autoComplete="current-password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} /></Field>
        <Field label="New email" hint="Leave empty to keep the current email."><input type="email" className="input" autoComplete="email" value={f.new_email} onChange={(e) => setF({ ...f, new_email: e.target.value })} /></Field>
        <Field label="New password" hint="At least 8 characters, with a letter and a number. Leave empty to keep the current password."><PasswordInput minLength={8} autoComplete="new-password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} /></Field>
        {f.new_password && <Field label="Type the new password again"><PasswordInput autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>}
        {error && <ErrorNote>{error}</ErrorNote>}
        <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : 'Save new sign-in details'}</button>
        <p className="text-xs text-cocoa-300">After saving, you will be signed out everywhere and asked to sign in again.</p>
      </form>
    </>
  )
}
