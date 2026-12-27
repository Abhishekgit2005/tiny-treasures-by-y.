import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, useLocation } from 'react-router-dom'
import { Info, X } from 'lucide-react'
import App from '../App'
import { AppProvider } from '../context/AppContext'
import '../index.css'
import { installMockApi, resetPreviewData } from './mockApi'

installMockApi()
// Some apps (WhatsApp, file viewers) open the file with a doubled hash like "#/#/shop". Collapse it to the last route.
const cleanHash = () => {
  const h = window.location.hash
  if ((h.match(/#/g) || []).length > 1) {
    const last = h.split('#').filter((x) => x && x !== '/').pop() || '/'
    window.location.replace(window.location.pathname + window.location.search + '#' + (last.startsWith('/') ? last : '/' + last))
  }
}
cleanHash()
window.addEventListener('hashchange', cleanHash)

// favicon (inline, so the single file needs nothing else)
import { FAVICON } from '../lib/brand'
const link = document.createElement('link'); link.rel = 'icon'; link.type = 'image/png'; link.href = FAVICON; document.head.appendChild(link)

function Guide() {
  const [open, setOpen] = useState(false)   // closed by default, so it never covers the page (it hid the sign-in form on phones)
  const loc = useLocation()
  useEffect(() => { setOpen(false) }, [loc.pathname])
  return (
    <div className="fixed bottom-3 left-3 z-[90] max-w-[calc(100vw-1.5rem)] text-sm sm:max-w-[320px]">
      {open ? (
        <div className="rounded-2xl border-2 border-ink bg-ivory p-4 shadow-pop">
          <div className="mb-2 flex items-center justify-between"><strong className="font-display text-xl">Preview guide</strong><button onClick={() => setOpen(false)} aria-label="Close guide"><X className="h-4 w-4" /></button></div>
          <p className="text-cocoa-500">This single file runs the real screens on sample data. Changes you make are saved in this browser, so they are still here when you reopen the file.</p>
          <ul className="mt-3 space-y-2">
            <li><b>Shop as a customer</b><br /><a className="link" href="#/login">Sign in</a>: demo@customer.com / demo1234</li>
            <li><b>Run the store as owner</b><br /><a className="link" href="#/admin/login">Owner sign in</a>: owner@demo.com / demo1234</li>
          </ul>
          <button className="link mt-3 text-xs" onClick={() => { if (confirm('Reset the preview to the original sample data? Your changes will be removed.')) resetPreviewData() }}>Reset sample data</button>
          <p className="mt-2 text-xs text-cocoa-300">Try: add to cart, check out, enter any transaction ID (like TEST123456), then sign in as owner and press Payment received. Also try Custom orders: send a request, then quote it as owner.</p>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full border-2 border-ink bg-gold p-2.5 font-bold shadow-pop-sm sm:px-3 sm:py-2" aria-label="Preview guide"><Info className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Preview guide</span><span className="sr-only sm:hidden">Preview guide</span></button>
      )}
    </div>
  )
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <AppProvider>
        <App />
        <Guide />
      </AppProvider>
    </HashRouter>
  </StrictMode>,
)
