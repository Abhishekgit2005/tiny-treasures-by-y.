import { Search } from 'lucide-react'

export function PageHead({ title, sub, children }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-4xl sm:text-5xl">{title}</h1>{sub && <p className="mt-1 text-cocoa-500">{sub}</p>}</div>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="relative min-w-[200px]">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cocoa-300" />
      <input type="search" className="input pl-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  )
}

export const Table = ({ children }) => <div className="panel overflow-x-auto"><table className="w-full min-w-[640px] border-collapse">{children}</table></div>
export const Thead = ({ cols }) => <thead className="border-b border-ink bg-ivory-200/60"><tr>{cols.map((c, i) => <th key={i} className="th">{c}</th>)}</tr></thead>
export const Row = ({ children, onClick }) => <tr onClick={onClick} className={`border-b border-cocoa/10 last:border-0 ${onClick ? 'cursor-pointer hover:bg-ivory-200/50' : ''}`}>{children}</tr>

export function Thumb({ src, className = 'h-12 w-10' }) {
  return <div className={`arch shrink-0 overflow-hidden bg-blush-100 ${className}`}>{src && <img src={src} alt="" className="h-full w-full object-cover" />}</div>
}

export function useDebounced(value, ms = 350) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}
import { useEffect, useState } from 'react'
