'use client'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const Card = ({ className, ...props }: ComponentProps<'section'>) => (
  <section className={cn('min-w-0 rounded-xl border bg-card shadow-card', className)} {...props} />
)
export const CardHeader = ({ title, hint, action, className }: { title: ReactNode; hint?: ReactNode; action?: ReactNode; className?: string }) => (
  <div className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4.5 pb-3', className)}>
    <div className="min-w-0">
      <h2 className="text-sm font-medium">{title}</h2>
      {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
    </div>
    {action}
  </div>
)
export const CardBody = ({ className, ...props }: ComponentProps<'div'>) => <div className={cn('px-5 pb-5', className)} {...props} />
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-md bg-muted', className)} />
