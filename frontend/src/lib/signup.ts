import type { Me, WhatsAppAccount } from '@/types'
import { api } from './api'

interface FacebookSdk {
  init(options: Record<string, unknown>): void
  login(cb: (res: { authResponse?: { code?: string } | null }) => void, options: Record<string, unknown>): void
}
declare global {
  interface Window { FB?: FacebookSdk; fbAsyncInit?: () => void; Razorpay?: new (options: Record<string, unknown>) => { open(): void } }
}

export function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src, async: true, crossOrigin: 'anonymous' })
    script.onload = () => resolve()
    script.onerror = () => { script.remove(); reject(new Error('Could not load the sign-in window. Check your connection or ad blocker.')) }
    document.body.append(script)
  })
}

async function loadSdk(meta: Me['meta']) {
  if (!window.FB) await loadScript('https://connect.facebook.net/en_US/sdk.js')
  if (!window.FB) throw new Error('Could not load the Meta sign-in window.')
  window.FB.init({ appId: meta.appId, version: meta.graphVersion, xfbml: false, autoLogAppEvents: true })
  return window.FB
}

const fromMeta = (origin: string) => { try { const h = new URL(origin).hostname; return h === 'facebook.com' || h.endsWith('.facebook.com') } catch { return false } }

/** Runs Meta Embedded Signup. The server exchanges the code, so no token ever reaches the browser. */
export async function connectAccount(meta: Me['meta']): Promise<WhatsAppAccount | null> {
  const FB = await loadSdk(meta)
  let ids: { wabaId: string; phoneNumberId: string } | null = null
  const onMessage = (event: MessageEvent) => {
    if (!fromMeta(event.origin)) return
    try {
      const msg = JSON.parse(event.data)
      if (msg.type === 'WA_EMBEDDED_SIGNUP' && msg.data?.waba_id && msg.data?.phone_number_id) ids = { wabaId: msg.data.waba_id, phoneNumberId: msg.data.phone_number_id }
    } catch { /* other SDK messages are not JSON */ }
  }
  window.addEventListener('message', onMessage)
  try {
    const code = await new Promise<string | null>((resolve) => FB.login((res) => resolve(res.authResponse?.code ?? null), {
      config_id: meta.configId, response_type: 'code', override_default_response_type: true, extras: { setup: {}, sessionInfoVersion: '3' },
    }))
    if (!code || !ids) return null
    return await api.post<WhatsAppAccount>('accounts/signup', { code, ...(ids as { wabaId: string; phoneNumberId: string }) })
  } finally {
    window.removeEventListener('message', onMessage)
  }
}
