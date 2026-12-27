/** Original sticker artwork: thick ink outlines, flat bright fills. Used as decoration and as placeholders. */
const INK = '#2B1C16'
const sw = { stroke: INK, strokeWidth: 3.5, strokeLinejoin: 'round', strokeLinecap: 'round' }

export function Daisy({ className = '', petal = '#FFFFFF', centre = '#F5C93C' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      {Array.from({ length: 8 }).map((_, i) => (
        <ellipse key={i} cx="50" cy="22" rx="9.5" ry="17" fill={petal} {...sw} transform={`rotate(${i * 45} 50 50)`} />
      ))}
      <circle cx="50" cy="50" r="13" fill={centre} {...sw} />
    </svg>
  )
}

export function Tulip({ className = '' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M50 94 V52" fill="none" {...sw} />
      <path d="M50 78 C30 76 24 64 20 52 C34 54 46 62 50 76" fill="#9DD08E" {...sw} />
      <path d="M50 70 C68 68 76 58 80 46 C66 48 54 56 50 68" fill="#9DD08E" {...sw} />
      <path d="M32 14 C32 34 38 52 50 52 C62 52 68 34 68 14 L58 24 L50 12 L42 24 Z" fill="#D93A22" {...sw} />
    </svg>
  )
}

export function Butterfly({ className = '', wing = '#F5B3CB', spot = '#FFFFFF' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M50 46 C42 14 12 10 12 32 C12 46 30 54 50 50 Z" fill={wing} {...sw} />
      <path d="M50 50 C30 56 18 70 28 84 C40 92 48 70 50 54 Z" fill="#F5C93C" {...sw} />
      <path d="M50 46 C58 14 88 10 88 32 C88 46 70 54 50 50 Z" fill={wing} {...sw} />
      <path d="M50 50 C70 56 82 70 72 84 C60 92 52 70 50 54 Z" fill="#F5C93C" {...sw} />
      <circle cx="28" cy="30" r="5" fill={spot} {...sw} strokeWidth="2.5" />
      <circle cx="72" cy="30" r="5" fill={spot} {...sw} strokeWidth="2.5" />
      <rect x="46" y="34" width="8" height="40" rx="4" fill={INK} stroke={INK} strokeWidth="2" />
      <path d="M48 34 C46 24 40 20 36 18 M52 34 C54 24 60 20 64 18" fill="none" {...sw} />
    </svg>
  )
}

export function Heart({ className = '' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M50 86 C14 60 10 36 28 24 C40 16 50 26 50 34 C50 26 60 16 72 24 C90 36 86 60 50 86 Z" fill="#D93A22" {...sw} />
    </svg>
  )
}

export function Sparkle({ className = '', fill = '#F5C93C' }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path d="M50 8 C54 34 66 46 92 50 C66 54 54 66 50 92 C46 66 34 54 8 50 C34 46 46 34 50 8 Z" fill={fill} {...sw} />
    </svg>
  )
}

/** Small rounded badge with an asterisk, like a sticker on a notebook. */
export function Asterisk({ className = '' }) {
  return (
    <span className={`inline-flex items-center justify-center rounded-lg border-2 border-ink bg-sage-600 text-white shadow-pop-sm ${className}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="h-3/5 w-3/5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" /></svg>
    </span>
  )
}

export function Bubble({ children, className = '' }) {
  return (
    <div className={`relative inline-block ${className}`}>
      <svg viewBox="0 0 150 90" className="block w-full" aria-hidden="true">
        <path d="M24 8 H126 a16 16 0 0 1 16 16 V52 a16 16 0 0 1 -16 16 H84 L58 84 L64 68 H24 a16 16 0 0 1 -16 -16 V24 a16 16 0 0 1 16 -16 Z" fill="#D93A22" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      </svg>
      <span className="absolute inset-x-0 top-[6%] flex h-[66%] items-center justify-center -rotate-3 font-display text-lg text-white sm:text-xl">{children}</span>
    </div>
  )
}

const ART = [
  ['bg-blush-100', Daisy], ['bg-gold-200', Butterfly], ['bg-sage-100', Tulip], ['bg-sky-100', Sparkle], ['bg-peach', Heart],
]
/** Colourful placeholder used when a product has no photo yet. */
export function StickerArt({ index = 0, className = '' }) {
  const [, Art] = ART[index % ART.length]
  return <div className={`flex h-full w-full items-center justify-center ${className}`}><Art className="h-1/2 w-1/2" /></div>
}
export const PANEL_COLORS = ART.map(([c]) => c)
