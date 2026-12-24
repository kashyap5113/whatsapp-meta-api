'use client'
import { Lock } from 'lucide-react'
import { motion } from 'motion/react'
import { usePathname, useRouter } from 'next/navigation'
import { Suspense, useEffect, type ReactNode } from 'react'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/shared/page'
import { useLive } from '@/hooks/use-live'
import { MeProvider, useCan } from '@/hooks/use-me'
import { useSession } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { Header } from './header'
import { itemFor } from './nav'
import { Sidebar } from './sidebar'

/** Only signed-in people get past this. The API enforces the same rules on every request. */
export function AppShell({ children }: { children: ReactNode }) {
  const { data, error, refetch } = useSession()
  const router = useRouter()
  const path = usePathname()
  const signedOut = data?.user === null
  useEffect(() => { if (signedOut) router.replace(`/login${path === '/' ? '' : `?next=${encodeURIComponent(path)}`}`) }, [signedOut, router, path])

  if (error && !data) return <div className="flex min-h-dvh items-center justify-center"><ErrorState title="Could not reach the server" message={error.message} onRetry={() => void refetch()} /></div>
  if (!data?.user) return <div className="mx-auto max-w-7xl p-8"><PageSkeleton /></div>
  return <MeProvider value={data}><Shell>{children}</Shell></MeProvider>
}

function Shell({ children }: { children: ReactNode }) {
  useLive()
  const path = usePathname()
  const can = useCan()
  const item = itemFor(path)
  const full = path.startsWith('/inbox')
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-60 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Skip to content</a>
      <div className="flex min-h-dvh">
        <Sidebar />
        <div className={cn('flex min-w-0 flex-1 flex-col', full && 'h-dvh')}>
          <Header />
          <main id="main" className={cn('min-w-0 flex-1', full ? 'min-h-0' : 'mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8')}>
            <motion.div key={item?.to ?? path} initial={{ opacity: 0, y: full ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} className={full ? 'h-full' : undefined}>
              {item?.need && !can(item.need) ? <EmptyState icon={Lock} title="Your role does not include this page" hint="Ask an admin to change your permissions." className="min-h-[60vh]" /> : <Suspense>{children}</Suspense>}
            </motion.div>
          </main>
        </div>
      </div>
    </>
  )
}
