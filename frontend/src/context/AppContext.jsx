import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

const EMPTY_CART = { items: [], item_count: 0, subtotal: 0, delivery_charge: 0, total: 0, free_delivery_threshold: null, has_issues: false }

export function AppProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [store, setStore] = useState(null)
  const [cart, setCart] = useState(EMPTY_CART)
  const [toasts, setToasts] = useState([])
  const toastId = useRef(0)

  const toast = useCallback((message, kind = 'ok') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, message, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  const refreshCart = useCallback(async () => {
    try { setCart(await api.get('/cart')) } catch { setCart(EMPTY_CART) }
  }, [])

  const loadStore = useCallback(async () => {
    try { setStore(await api.get('/settings')) } catch { /* shown with defaults */ }
  }, [])

  useEffect(() => {
    loadStore()
    api.get('/auth/me')
      .then(async (u) => {
        setUser(u)
        if (u.role === 'customer') await refreshCart()
      })
      .catch(() => setUser(null))
      .finally(() => setReady(true))
  }, [loadStore, refreshCart])

  const afterAuth = useCallback(async (res) => {
    setUser(res.user)
    if (res.user.role === 'customer') await refreshCart()
    return res.user
  }, [refreshCart])

  const login = useCallback(async (email, password) => afterAuth(await api.post('/auth/login', { email, password })), [afterAuth])
  const adminLogin = useCallback(async (email, password) => afterAuth(await api.post('/auth/admin/login', { email, password })), [afterAuth])
  const register = useCallback(async (data) => afterAuth(await api.post('/auth/register', data)), [afterAuth])
  const logout = useCallback(async () => {
    try { await api.post('/auth/logout') } catch { /* cookie is cleared server-side when reachable */ }
    setUser(null)
    setCart(EMPTY_CART)
  }, [])

  const cartAction = useCallback(async (fn) => {
    const next = await fn()
    setCart(next)
    return next
  }, [])

  const value = useMemo(() => ({
    user, ready, store, cart, toasts, toast, setUser, loadStore, refreshCart,
    login, adminLogin, register, logout,
    addToCart: (product_id, variant_id, quantity = 1) => cartAction(() => api.post('/cart/items', { product_id, variant_id: variant_id || null, quantity })),
    setQty: (id, quantity) => cartAction(() => api.patch(`/cart/items/${id}`, { quantity })),
    removeItem: (id) => cartAction(() => api.del(`/cart/items/${id}`)),
  }), [user, ready, store, cart, toasts, toast, loadStore, refreshCart, login, adminLogin, register, logout, cartAction])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
