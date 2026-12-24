'use client'
import { ErrorState } from '@/components/shared/page'

export default function RouteError({ reset }: { error: Error; reset: () => void }) {
  return <div className="flex min-h-[70vh] items-center justify-center"><ErrorState title="This page could not load" onRetry={reset} /></div>
}
