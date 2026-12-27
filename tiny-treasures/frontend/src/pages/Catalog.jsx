import { Link } from 'react-router-dom'
import DocViewer from '../components/DocViewer'
import { catalogPages, catalogPdf } from '../data/docs'
import { useTitle } from '../lib/useTitle'

export function CatalogPage() {
  useTitle('Catalog')
  return (
    <div>
      <section className="band checker">
        <div className="container-x py-12 sm:py-16">
          <p className="eyebrow">Ideas to start from</p>
          <h1 className="mt-3 text-5xl sm:text-7xl">Our catalog<span className="text-tomato">.</span></h1>
          <p className="mt-5 max-w-2xl text-lg font-semibold leading-relaxed text-cocoa-500">A look at the kinds of pieces we can make for you. The photos are for reference only. Every piece is handmade and customisable, so yours may look slightly different.</p>
          <div className="mt-6 flex flex-wrap gap-3"><Link to="/custom" className="btn-primary">Order a custom piece</Link><Link to="/shop" className="btn-ghost">Shop ready pieces</Link></div>
        </div>
      </section>
      <div className="container-x py-12 sm:py-16"><DocViewer title="Tiny Treasures catalog" pages={catalogPages} pdf={catalogPdf} filename="Tiny-Treasures-Catalog.pdf" cols="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" /></div>
    </div>
  )
}
