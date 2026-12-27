const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 })

/** Backend amounts are integer paise. */
export const money = (paise) => inr.format((paise || 0) / 100)
export const toPaise = (rupees) => Math.round(Number(rupees || 0) * 100)
export const toRupees = (paise) => (paise == null ? '' : String(paise / 100))

export const dateTime = (iso) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
export const dateOnly = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export const STATUS_LABEL = {
  pending: 'Order received', confirmed: 'Confirmed', processing: 'Being prepared',
  shipped: 'On its way', delivered: 'Delivered', cancelled: 'Cancelled',
}
export const PAYMENT_LABEL = {
  pending: 'Awaiting payment', submitted: 'Payment being checked', paid: 'Paid', failed: 'Payment not found',
  refund_pending: 'Refund due', refunded: 'Refunded', cancelled: 'Cancelled',
}
export const CUSTOM_LABEL = {
  submitted: 'Request received', quoted: 'Quote ready', accepted: 'Accepted', declined: 'Declined',
  rejected: 'Not possible', withdrawn: 'Withdrawn',
}
export const AVAILABILITY_LABEL = { in_stock: 'In stock', low_stock: 'Only a few left', out_of_stock: 'Sold out' }
