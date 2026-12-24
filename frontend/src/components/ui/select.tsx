'use client'
import { Check, ChevronDown } from 'lucide-react'
import { Select as S } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'
import { fieldClass } from './input'

export const Select = S.Root
export const SelectValue = S.Value

export const SelectTrigger = ({ className, children, ...props }: ComponentProps<typeof S.Trigger>) => (
  <S.Trigger
    className={cn(fieldClass, 'flex h-9 items-center justify-between gap-2 px-3 text-left data-placeholder:text-subtle [&>span]:truncate', className)}
    {...props}
  >
    {children}
    <S.Icon asChild><ChevronDown className="size-4 shrink-0 text-subtle" /></S.Icon>
  </S.Trigger>
)

export const SelectContent = ({ className, children, ...props }: ComponentProps<typeof S.Content>) => (
  <S.Portal>
    <S.Content
      position="popper"
      sideOffset={4}
      className={cn('z-50 max-h-72 min-w-(--radix-select-trigger-width) overflow-hidden rounded-lg border bg-popover shadow-lg data-[state=open]:animate-in data-[state=open]:fade-in-0', className)}
      {...props}
    >
      <S.Viewport className="p-1">{children}</S.Viewport>
    </S.Content>
  </S.Portal>
)

export const SelectItem = ({ className, children, ...props }: ComponentProps<typeof S.Item>) => (
  <S.Item
    className={cn('relative flex cursor-pointer items-center rounded-sm py-1.5 pr-8 pl-2.5 text-[13px] outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-muted', className)}
    {...props}
  >
    <S.ItemText>{children}</S.ItemText>
    <S.ItemIndicator className="absolute right-2.5"><Check className="size-3.5" /></S.ItemIndicator>
  </S.Item>
)
