import { num, percent } from '@/lib/format'
import { pct } from '@/lib/utils'
import type { DeliveryStats } from '@/types'
import { DELIVERY_SERIES } from './chart-kit'

/** One whole split by how far each message got. */
export function DeliveryBreakdown({ stats }: { stats: DeliveryStats }) {
  const parts = [stats.read, stats.delivered - stats.read, Math.max(0, stats.sent - stats.delivered - stats.failed), stats.failed].map((value, i) => ({ ...DELIVERY_SERIES[i]!, value })).filter((p) => p.key !== 'waiting' || p.value > 0)
  return (
    <div>
      <p className="text-[26px] leading-tight font-medium tracking-[-0.02em]">{percent(pct(stats.delivered, stats.sent))}</p>
      <p className="text-[13px] text-muted-foreground">delivered</p>
      <div className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${percent(pct(p.value, stats.sent))}`).join(', ')}>
        {parts.map((p) => p.value > 0 && <div key={p.key} title={`${p.label}: ${num(p.value)}`} style={{ width: `${pct(p.value, stats.sent)}%`, background: p.color }} />)}
      </div>
      <dl className="mt-4 divide-y text-[13px]">
        {parts.map((p) => (
          <div key={p.key} className="flex items-center gap-2 py-2.5">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            <dt>{p.label}</dt>
            <dd className="ml-auto text-muted-foreground tabular-nums">{num(p.value)}</dd>
            <dd className="w-14 text-right font-medium tabular-nums">{percent(pct(p.value, stats.sent))}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Horizontal bars, 0 to 100%, one hue. */
export const RateBars = ({ rows }: { rows: Array<{ id: string; label: string; hint: string; value: number }> }) => (
  <ul className="grid gap-4">
    {rows.map((r) => (
      <li key={r.id} title={`${r.label}: ${percent(r.value)}`}>
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
          <span className="truncate">{r.label}<span className="ml-2 text-xs text-muted-foreground">{r.hint}</span></span>
          <span className="font-medium tabular-nums">{percent(r.value, 0)}</span>
        </div>
        <div className="h-2 rounded-r-[4px] bg-muted"><div className="h-full rounded-r-[4px] bg-chart-read" style={{ width: `${r.value}%` }} /></div>
      </li>
    ))}
  </ul>
)
