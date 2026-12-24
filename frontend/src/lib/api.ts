/** The only place that talks to the backend. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields: Record<string, unknown> = {}) {
    super(message)
  }
}

type Params = Record<string, string | number | boolean | null | undefined>
export const query = (params: Params) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== 'all') q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ''
}

const cookie = (name: string) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? ''

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData
  let res: Response
  try {
    res = await fetch(`/api/v1/${path}`, {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(method !== 'GET' && { 'X-CSRFToken': cookie('csrftoken') }), ...(body !== undefined && !form && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'network', 'Could not reach the server. Check your connection.')
  }
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.code ?? 'error', data?.message ?? 'Something went wrong. Try again.', data?.fields)
  return data as T
}

export const api = {
  get: <T,>(path: string, params: Params = {}) => request<T>('GET', path + query(params)),
  post: <T,>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T,>(path: string, body: unknown) => request<T>('PATCH', path, body),
  put: <T,>(path: string, body: unknown) => request<T>('PUT', path, body),
  del: (path: string) => request<void>('DELETE', path),
}

/** The first message in a possibly nested field error. */
export function firstMessage(e: unknown): string | null {
  if (typeof e === 'string') return e
  if (e && typeof e === 'object') for (const v of Object.values(e)) { const m = firstMessage(v); if (m) return m }
  return null
}
