'use client'
import { Check, Minus } from 'lucide-react'
import { Avatar as A, Checkbox as C, RadioGroup as R, Switch as S, Tooltip as T } from 'radix-ui'
import type { ComponentProps, ReactNode } from 'react'
import { cn, initials } from '@/lib/utils'

export const Switch = ({ className, ...props }: ComponentProps<typeof S.Root>) => (
  <S.Root
    className={cn('relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-input transition-colors after:absolute after:-inset-2 disabled:opacity-50 data-[state=checked]:bg-brand', className)}
    {...props}
  >
    <S.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[18px]" />
  </S.Root>
)

export const Checkbox = ({ className, ...props }: ComponentProps<typeof C.Root>) => (
  <C.Root
    className={cn('relative inline-flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-subtle/70 bg-card after:absolute after:-inset-2 disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground', className)}
    {...props}
  >
    <C.Indicator>{props.checked === 'indeterminate' ? <Minus className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}</C.Indicator>
  </C.Root>
)

export const RadioCards = ({ className, ...props }: ComponentProps<typeof R.Root>) => <R.Root className={cn('grid gap-2', className)} {...props} />
export const RadioCard = ({ title, hint, value, disabled, className }: { title: ReactNode; hint?: ReactNode; value: string; disabled?: boolean; className?: string }) => (
  <R.Item
    value={value}
    disabled={disabled}
    className={cn('group flex items-center gap-3 rounded-lg border bg-card px-3.5 py-3 text-left transition-colors hover:border-subtle/60 disabled:opacity-50 data-[state=checked]:border-foreground', className)}
  >
    <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-subtle/70 group-data-[state=checked]:border-foreground">
      <R.Indicator className="size-2 rounded-full bg-foreground" />
    </span>
    <span className="min-w-0">
      <span className="block text-[13px] font-medium">{title}</span>
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </span>
  </R.Item>
)

const TINTS = ['bg-[#e3ecf9] text-[#2c4a7c]', 'bg-[#f7e6dc] text-[#7d4526]', 'bg-[#e2f1e8] text-[#23613f]', 'bg-[#efe6f6] text-[#5c3c7c]', 'bg-[#f8ecd2] text-[#73530f]', 'bg-[#e0eff1] text-[#225a63]']
export function Avatar({ name, className }: { name: string; className?: string }) {
  const tint = TINTS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % TINTS.length]
  return (
    <A.Root className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium select-none', tint, className)} aria-hidden>
      <A.Fallback>{initials(name)}</A.Fallback>
    </A.Root>
  )
}

export const TooltipProvider = T.Provider
export const Tooltip = ({ label, children, side = 'top', disabled }: { label: ReactNode; children: ReactNode; side?: 'top' | 'right' | 'bottom' | 'left'; disabled?: boolean }) =>
  disabled ? children : (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-50 max-w-60 rounded-md bg-[#171a21] px-2.5 py-1.5 text-xs text-white shadow-lg animate-in fade-in-0 dark:bg-[#eceff3] dark:text-[#171a21]">
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
