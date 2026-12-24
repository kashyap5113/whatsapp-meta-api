'use client'
import { Label as L } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const Label = ({ className, ...props }: ComponentProps<typeof L.Root>) => (
  <L.Root className={cn('text-[13px] font-medium', className)} {...props} />
)
