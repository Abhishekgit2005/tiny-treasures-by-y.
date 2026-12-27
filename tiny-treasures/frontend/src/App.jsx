import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { RequireAdmin, RequireCustomer } from './components/Guards'
import Layout from './components/Layout'
import { PageLoader } from './components/ui'
import Home from './pages/Home'
import { Shop, ProductPage } from './pages/Shop'
import { CartPage, CheckoutPage, ConfirmationPage } from './pages/Checkout'
import { LoginPage, RegisterPage } from './pages/Auth'
import { AccountPage, OrderPage } from './pages/Account'
import { About, NotFound } from './pages/Misc'
import { CustomPage, CustomRequestPage } from './pages/Custom'
import { CatalogPage } from './pages/Catalog'

const AdminApp = lazy(() => import('./admin/AdminApp'))
const AdminLogin = lazy(() => import('./admin/AdminLogin'))

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/*" element={<RequireAdmin><AdminApp /></RequireAdmin>} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="shop" element={<Shop />} />
          <Route path="shop/:slug" element={<ProductPage />} />
          <Route path="custom" element={<CustomPage />} />
          <Route path="custom/:id" element={<RequireCustomer><CustomRequestPage /></RequireCustomer>} />
          <Route path="catalog" element={<CatalogPage />} />
          <Route path="about" element={<About />} />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="cart" element={<RequireCustomer><CartPage /></RequireCustomer>} />
          <Route path="checkout" element={<RequireCustomer><CheckoutPage /></RequireCustomer>} />
          <Route path="orders/:id/confirmation" element={<RequireCustomer><ConfirmationPage /></RequireCustomer>} />
          <Route path="orders/:id" element={<RequireCustomer><OrderPage /></RequireCustomer>} />
          <Route path="account" element={<RequireCustomer><AccountPage /></RequireCustomer>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
