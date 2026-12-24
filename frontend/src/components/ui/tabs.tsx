'use client'
import { Tabs as T } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Tabs = T.Root
export const TabsContent = ({ className, ...props }: ComponentProps<typeof T.Content>) => <T.Content className={cn('outline-none', className)} {...props} />
export const TabsList = ({ className, ...props }: ComponentProps<typeof T.List>) => (
  <T.List className={cn('inline-flex max-w-full gap-0.5 overflow-x-auto rounded-md bg-muted p-0.5', className)} {...props} />
)
export const TabsTrigger = ({ className, ...props }: ComponentProps<typeof T.Trigger>) => (
  <T.Trigger
    className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-card', className)}
    {...props}
  />
)
