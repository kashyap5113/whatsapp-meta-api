'use client'
import { CircleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, Skeleton } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export const PageHeader = ({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) => (
  <header className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
    <div className="min-w-0">
      <h1 className="text-xl font-medium tracking-[-0.01em]">{title}</h1>
      {subtitle && <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </header>
)

export const EmptyState = ({ icon: Icon, title, hint, action, className }: { icon: LucideIcon; title: string; hint?: string; action?: ReactNode; className?: string }) => (
  <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
    <Icon className="mb-3 size-6 text-subtle" strokeWidth={1.5} />
    <p className="font-medium">{title}</p>
    {hint && <p className="mt-1 max-w-xs text-[13px] text-pretty text-muted-foreground">{hint}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
)

export const ErrorState = ({ title = 'Something went wrong', message, onRetry }: { title?: string; message?: string; onRetry?: () => void }) => (
  <EmptyState icon={CircleAlert} title={title} hint={message} action={onRetry && <Button variant="outline" onClick={onRetry}>Try again</Button>} />
)

export const PageSkeleton = () => (
  <div aria-busy="true" aria-label="Loading">
    <Skeleton className="mb-6 h-8 w-48" />
    <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => <Card key={i} className="p-5"><Skeleton className="h-3.5 w-24" /><Skeleton className="mt-4 h-7 w-20" /></Card>)}
    </div>
    <Card className="p-5"><Skeleton className="h-64" /></Card>
  </div>
)

export function Notice({ tone = 'info', icon: Icon = CircleAlert, children, action }: { tone?: 'info' | 'warning' | 'danger' | 'success'; icon?: LucideIcon; children: ReactNode; action?: ReactNode }) {
  const tones = {
    info: 'bg-info text-info-foreground',
    warning: 'bg-warning text-warning-foreground',
    danger: 'bg-danger text-danger-foreground',
    success: 'bg-success text-success-foreground',
  }
  return (
    <div role="status" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3.5 py-2.5 text-[13px]', tones[tone])}>
      <Icon className="size-4 shrink-0" />
      <div className="min-w-0 flex-1 basis-48">{children}</div>
      {action}
    </div>
  )
}

export const DetailRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-4 py-2.5 text-[13px]">
    <dt className="shrink-0 text-muted-foreground">{label}</dt>
    <dd className="min-w-0 text-right break-words">{children}</dd>
  </div>
)

/** Loading and error states for a query. Renders its children once data has arrived. */
export function Loaded<T>({ query, children, skeleton }: { query: { data?: T; error: Error | null; refetch: () => unknown }; children: (data: T) => ReactNode; skeleton?: ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>
  if (query.error) return <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
  return <>{skeleton ?? <div className="grid gap-4 p-5" aria-busy="true" aria-label="Loading">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-7" />)}</div>}</>
}
