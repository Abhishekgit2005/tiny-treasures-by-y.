import { Download, FileText } from 'lucide-react'
import { useState } from 'react'

/** Page images for reading online, plus the original PDF to download. */
export default function DocViewer({ title, pages, pdf, filename, cols = 'sm:grid-cols-2 lg:grid-cols-3' }) {
  const [open, setOpen] = useState(null)
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <a href={pdf} download={filename} className="btn-primary"><Download className="h-4 w-4" /> Download the PDF</a>
        <a href={pdf} target="_blank" rel="noreferrer" className="btn-ghost"><FileText className="h-4 w-4" /> Open full PDF</a>
        <span className="text-sm font-semibold text-cocoa-500">{pages.length} pages. Tap a page to enlarge.</span>
      </div>
      <ul className={`mt-6 grid gap-5 ${cols}`}>
        {pages.map((src, i) => (
          <li key={src}>
            <button type="button" onClick={() => setOpen(i)} className="card block w-full text-left hover:-translate-y-1" aria-label={`${title}, page ${i + 1}`}>
              <img src={src} alt={`${title}, page ${i + 1}`} loading="lazy" className="w-full" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-ink/80 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`${title}, page ${open + 1}`} onClick={() => setOpen(null)}>
          <div className="mb-3 flex items-center justify-between gap-3" onClick={(e) => e.stopPropagation()}>
            <span className="font-display text-xl text-ivory">Page {open + 1} of {pages.length}</span>
            <div className="flex gap-2">
              <button className="btn-ghost btn-sm" disabled={open === 0} onClick={() => setOpen(open - 1)}>Previous</button>
              <button className="btn-ghost btn-sm" disabled={open === pages.length - 1} onClick={() => setOpen(open + 1)}>Next</button>
              <button className="btn-gold btn-sm" onClick={() => setOpen(null)}>Close</button>
            </div>
          </div>
          <div className="flex-1 overflow-auto"><img src={pages[open]} alt={`${title}, page ${open + 1}`} className="mx-auto max-h-full rounded-xl border-2 border-ink bg-white" onClick={(e) => e.stopPropagation()} /></div>
        </div>
      )}
    </div>
  )
}
