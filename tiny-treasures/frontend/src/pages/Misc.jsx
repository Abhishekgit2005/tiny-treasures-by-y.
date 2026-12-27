import { Link } from 'react-router-dom'
import { Empty } from '../components/ui'
import { useApp } from '../context/AppContext'
import { useTitle } from '../lib/useTitle'
import { LOGO_BADGE } from '../lib/brand'
import { Butterfly, Tulip } from '../components/Stickers'

export function About() {
  useTitle('Our story')
  const { store } = useApp()
  return (
    <div className="container-x py-14 sm:py-20">
      <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.2fr]">
        <div className="card relative mx-auto flex aspect-[4/5] w-full max-w-sm rotate-2 items-center justify-center bg-sage-100"><Tulip className="absolute left-5 top-6 h-20 w-20 -rotate-12" /><Butterfly className="absolute bottom-6 right-5 h-20 w-20 rotate-12" /><img src={LOGO_BADGE} alt="" className="w-3/5" /></div>
        <div>
          <h1 className="text-5xl leading-none sm:text-6xl xl:text-7xl">{(store?.business_name || 'Tiny Treasures by Y').replace(/ by Y$/, '\u00A0by\u00A0Y')}</h1>
          <p className="mt-6 max-w-xl text-xl leading-relaxed text-cocoa-500">{store?.description}</p>
          <p className="mt-5 font-display text-3xl text-tomato">Made from scraps. Made with heart.</p>
          <div className="mt-8 flex flex-wrap gap-4"><Link to="/shop" className="btn-primary">See what's on the shelf</Link><Link to="/custom" className="btn-gold">Order a custom piece</Link>{store?.contact_email && <a className="btn-ghost" href={`mailto:${store.contact_email}`}>Write to us</a>}</div>
        </div>
      </div>
    </div>
  )
}

export function NotFound() {
  useTitle('Page not found')
  return <div className="container-x py-16"><Empty title="This page has wandered off" action={<Link to="/" className="btn-primary" onClick={() => { if (!window.location.hash.startsWith("#/") || window.location.hash.length > 2) window.location.hash = "#/" }}>Back to the home page</Link>}>The link may be old or mistyped.</Empty></div>
}
