const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

async function request(method, path, { body, params, form } = {}) {
  const url = new URL(BASE + path, 'http://localhost')
  if (params) Object.entries(params).forEach(([k, v]) => v !== undefined && v !== null && v !== '' && url.searchParams.set(k, v))
  const init = { method, credentials: 'include', headers: {} }
  if (form) init.body = form
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  let res
  try {
    res = await fetch(url.pathname + url.search, init)
  } catch {
    throw new ApiError(0, 'Cannot reach the store right now. Check your connection and try again.')
  }
  if (res.status === 204) return null
  let data = null
  try { data = await res.json() } catch { /* empty body */ }
  if (!res.ok) {
    const e = data?.error
    throw new ApiError(res.status, e?.message || 'Something went wrong. Please try again.', e?.details)
  }
  return data
}

export const api = {
  get: (p, params) => request('GET', p, { params }),
  post: (p, body) => request('POST', p, { body }),
  put: (p, body) => request('PUT', p, { body }),
  patch: (p, body) => request('PATCH', p, { body }),
  del: (p, params) => request('DELETE', p, { params }),
  upload: (p, form) => request('POST', p, { form }),
}
