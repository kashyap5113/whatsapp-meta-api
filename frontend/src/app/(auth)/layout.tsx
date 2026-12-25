import { Suspense, type ReactNode } from 'react'
import { Logo } from '@/components/layout/sidebar'

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5"><Logo className="size-8" /><span className="text-lg font-medium tracking-[-0.01em]">SkyERP</span></div>
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-card"><Suspense>{children}</Suspense></div>
    </main>
  )
}
