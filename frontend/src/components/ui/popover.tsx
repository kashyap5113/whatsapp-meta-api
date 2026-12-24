'use client'
import { Popover as P } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Popover = P.Root
export const PopoverTrigger = P.Trigger
export const PopoverClose = P.Close
export const PopoverContent = ({ className, align = 'end', sideOffset = 6, ...props }: ComponentProps<typeof P.Content>) => (
  <P.Portal>
    <P.Content
      align={align}
      sideOffset={sideOffset}
      collisionPadding={12}
      className={cn('z-50 w-80 rounded-lg border bg-popover shadow-lg outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0', className)}
      {...props}
    />
  </P.Portal>
)
