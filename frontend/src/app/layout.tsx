import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'
import { Providers } from './providers'

export const metadata: Metadata = { title: { default: 'SkyERP', template: '%s | SkyERP' }, description: 'Manage WhatsApp conversations, campaigns and templates.', icons: '/favicon.svg', robots: { index: false } }
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f8fafc' }, { media: '(prefers-color-scheme: dark)', color: '#12151b' }] }

/** Applies the saved theme before the first paint. */
const theme = `try{if(JSON.parse(localStorage.getItem('relay-ui')).state.theme==='dark')document.documentElement.classList.add('dark')}catch{}`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: theme }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  )
}
