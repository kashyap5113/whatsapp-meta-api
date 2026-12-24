'use client'
import { DropdownMenu as M } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const DropdownMenu = M.Root
export const DropdownMenuTrigger = M.Trigger

export const DropdownMenuContent = ({ className, align = 'end', sideOffset = 6, ...props }: ComponentProps<typeof M.Content>) => (
  <M.Portal>
    <M.Content
      align={align}
      sideOffset={sideOffset}
      className={cn('z-50 min-w-44 rounded-lg border bg-popover p-1 shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-98', className)}
      {...props}
    />
  </M.Portal>
)
export const DropdownMenuItem = ({ className, destructive, ...props }: ComponentProps<typeof M.Item> & { destructive?: boolean }) => (
  <M.Item
    className={cn("flex cursor-pointer items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-[13px] outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-muted [&_svg:not([class*='size-'])]:size-4 [&_svg]:text-subtle", destructive && 'text-danger-foreground [&_svg]:text-danger-foreground', className)}
    {...props}
  />
)
export const DropdownMenuLabel = ({ className, ...props }: ComponentProps<typeof M.Label>) => (
  <M.Label className={cn('px-2.5 py-1.5 text-xs text-muted-foreground', className)} {...props} />
)
export const DropdownMenuSeparator = () => <M.Separator className="-mx-1 my-1 h-px bg-border" />
