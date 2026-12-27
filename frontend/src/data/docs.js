import priceListPdf from '../assets/docs/Tiny-Treasures-Price-List.pdf'
import catalogPdf from '../assets/docs/Tiny-Treasures-Catalog.pdf'

const sorted = (m) => Object.entries(m).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v)
export const priceListPages = sorted(import.meta.glob('../assets/docs/price-list/*.jpg', { eager: true, import: 'default' }))
export const catalogPages = sorted(import.meta.glob('../assets/docs/catalog/*.jpg', { eager: true, import: 'default' }))
export { priceListPdf, catalogPdf }
