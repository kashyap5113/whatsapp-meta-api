'use client'
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export function KpiCard({ label, value, icon: Icon, delta, note }: { label: string; value: string; icon: LucideIcon; delta?: { value: number; suffix?: string } | null; note?: string }) {
  const flat = !delta || Math.abs(delta.value) < 0.05
  const up = !!delta && delta.value > 0
  const Trend = flat ? Minus : up ? ArrowUpRight : ArrowDownRight
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center justify-between text-muted-foreground">
        <p className="text-[13px]">{label}</p>
        <Icon className="size-4 text-subtle" strokeWidth={1.75} />
      </div>
      <p className="mt-2 text-[26px] leading-tight font-medium tracking-[-0.02em]">{value}</p>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
        {delta && (
          <span className={cn('inline-flex items-center gap-0.5 font-medium', !flat && (up ? 'text-success-foreground' : 'text-danger-foreground'))}>
            <Trend className="size-3.5" />{Math.abs(delta.value).toFixed(1)}{delta.suffix ?? '%'}
          </span>
        )}
        {note}
      </p>
    </Card>
  )
}
