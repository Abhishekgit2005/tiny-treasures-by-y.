import { Navigate, useLocation } from 'react-router-dom'
import { useApp } from '../context/AppContext'
import { PageLoader } from './ui'

/** UX guard only. The API enforces access on every request; this just avoids showing screens that would fail. */
export function RequireCustomer({ children }) {
  const { user, ready } = useApp()
  const loc = useLocation()
  if (!ready) return <PageLoader />
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname + loc.search }} replace />
  if (user.role !== 'customer') return <Navigate to="/admin" replace />
  return children
}

export function RequireAdmin({ children }) {
  const { user, ready } = useApp()
  if (!ready) return <PageLoader />
  if (!user || user.role !== 'admin') return <Navigate to="/admin/login" replace />
  return children
}
