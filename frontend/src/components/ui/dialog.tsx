'use client'
import { X } from 'lucide-react'
import { Dialog as D } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

export const Dialog = D.Root
export const DialogTrigger = D.Trigger
export const DialogClose = D.Close

const overlay = 'fixed inset-0 z-50 bg-[#0d1016]/45 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0'

export function DialogContent({ className, children, ...props }: ComponentProps<typeof D.Content>) {
  return (
    <D.Portal>
      <D.Overlay className={overlay} />
      <D.Content
        aria-describedby={undefined}
        className={cn('fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border bg-popover shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-98 data-[state=closed]:animate-out data-[state=closed]:fade-out-0', className)}
        {...props}
      >
        {children}
        <D.Close className="absolute top-3.5 right-3.5 rounded-md p-1.5 text-subtle hover:bg-muted hover:text-foreground" aria-label="Close">
          <X className="size-4" />
        </D.Close>
      </D.Content>
    </D.Portal>
  )
}

export const DialogHeader = ({ title, description }: { title: ReactNode; description?: ReactNode }) => (
  <div className="shrink-0 px-5 pt-5 pr-12 pb-3">
    <D.Title className="text-base font-medium">{title}</D.Title>
    {description && <D.Description className="mt-1 text-[13px] text-muted-foreground">{description}</D.Description>}
  </div>
)
export const DialogBody = ({ className, ...props }: ComponentProps<'div'>) => (
  <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-2', className)} {...props} />
)
export const DialogFooter = ({ className, ...props }: ComponentProps<'div'>) => (
  <div className={cn('flex shrink-0 flex-wrap justify-end gap-2 px-5 pt-3 pb-5', className)} {...props} />
)

export function SheetContent({ side = 'right', className, children, title, ...props }: ComponentProps<typeof D.Content> & { side?: 'left' | 'right'; title: string }) {
  return (
    <D.Portal>
      <D.Overlay className={overlay} />
      <D.Content
        aria-describedby={undefined}
        className={cn(
          'fixed inset-y-0 z-50 flex w-[min(100%-3rem,24rem)] flex-col border bg-popover shadow-2xl outline-none duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out',
          side === 'right' ? 'right-0 data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right' : 'left-0 data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left',
          className,
        )}
        {...props}
      >
        <D.Title className="sr-only">{title}</D.Title>
        {children}
        <D.Close className="absolute top-3.5 right-3.5 rounded-md p-1.5 text-subtle hover:bg-muted hover:text-foreground" aria-label="Close">
          <X className="size-4" />
        </D.Close>
      </D.Content>
    </D.Portal>
  )
}
