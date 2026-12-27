import { Link } from 'react-router-dom'
import { LOGO_BADGE, LOGO_FULL } from '../lib/brand'
import { useApp } from '../context/AppContext'

/** Logo artwork: the cherry badge from the price list. variant 'badge' is the round badge, anything else the full stacked logo. */
export function Logo({ variant = 'stacked', className = 'h-12', to = '/', alt = 'Tiny Treasures by Y' }) {
  const file = variant === 'badge' ? LOGO_BADGE : LOGO_FULL
  const img = <img src={file} alt={alt} className={className} draggable="false" />
  return to ? <Link to={to} aria-label="Tiny Treasures by Y, home" className="inline-flex shrink-0">{img}</Link> : img
}

/** Navbar brand: the badge plus the business name (taken from store settings, so a rename shows up here). */
export function ResponsiveLogo({ to = '/' }) {
  const { store } = useApp()
  const name = store?.business_name || 'Tiny Treasures by Y'
  const [main, by] = name.includes(' by ') ? name.split(/ by (.+)/) : [name, '']
  return (
    <Link to={to} aria-label={`${name}, home`} className="inline-flex min-w-0 shrink items-center gap-2.5">
      <img src={LOGO_BADGE} alt="" className="h-14 w-14 shrink-0 object-contain sm:h-[68px] sm:w-[68px]" />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="truncate font-display text-xl text-ink sm:text-[28px]">{main}</span>
        {by && <span className="mt-1 self-start rounded-full border-2 border-ink bg-gold px-2 py-0.5 text-[11px] font-extrabold leading-none text-ink">by {by}</span>}
      </span>
    </Link>
  )
}
