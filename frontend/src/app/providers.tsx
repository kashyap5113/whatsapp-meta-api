'use client'
import { QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { Toaster } from 'sonner'
import { ConfirmDialog } from '@/components/shared/confirm'
import { TooltipProvider } from '@/components/ui/controls'
import { makeClient } from '@/lib/queries'
import { useUi } from '@/store/ui'

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(makeClient)
  const theme = useUi((s) => s.theme)
  useEffect(() => { void useUi.persist.rehydrate() }, [])
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.18, ease: 'easeOut' }}>
        <TooltipProvider delayDuration={250}>
          {children}
          <ConfirmDialog />
          <Toaster theme={theme} position="top-center" toastOptions={{ style: { fontFamily: 'inherit', borderRadius: 10 } }} />
        </TooltipProvider>
      </MotionConfig>
    </QueryClientProvider>
  )
}
