import type { LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { cn } from '@/lib/utils'

const TINT = {
  green: ['from-[#25b862] to-[#0f7a5a]', 'var(--chart-read)'],
  blue: ['from-[#4f8ff5] to-[#2458c9]', 'var(--chart-delivered)'],
  amber: ['from-[#f5b32f] to-[#d98306]', '#e09a1a'],
  violet: ['from-[#a869f0] to-[#7233c9]', '#8b4fdb'],
} as const

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const top = Math.max(...values), low = Math.min(...values)
  const y = (v: number) => (top === low ? 22 : 22 - ((v - low) / (top - low)) * 20)
  return (
    <svg viewBox="0 0 80 24" preserveAspectRatio="none" aria-hidden className="hidden h-7 w-20 shrink-0 overflow-visible sm:block">
      <polyline points={values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 80},${y(v)}`).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function StatCard({ label, value, note, icon: Icon, tint, trend, href }: { label: string; value: string; note: string; icon: LucideIcon; tint: keyof typeof TINT; trend?: number[]; href?: string }) {
  const [tile, line] = TINT[tint]
  const body = (
    <>
      <div className="flex items-center gap-2.5">
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white', tile)}><Icon className="size-4" /></span>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      </div>
      <p className="mt-3 text-[28px] leading-tight font-semibold tracking-[-0.02em]">{value}</p>
      <div className="mt-1 flex items-end justify-between gap-3">
        <p className="text-xs text-muted-foreground">{note}</p>
        {trend && trend.length > 1 && <Sparkline values={trend} color={line} />}
      </div>
    </>
  )
  const style = 'block min-w-0 rounded-2xl border bg-card p-4 shadow-card sm:p-5'
  return href ? <Link href={href} className={cn(style, 'transition-colors hover:border-subtle/50')}>{body}</Link> : <div className={style}>{body}</div>
}
