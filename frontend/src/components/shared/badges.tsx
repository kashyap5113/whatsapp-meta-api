'use client'
import { Check, CircleDashed, CircleHelp, Clock, Pause, Play, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { OptIn } from '@/types'

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral'
const TONES: Record<Tone, string> = {
  success: 'bg-success text-success-foreground',
  warning: 'bg-warning text-warning-foreground',
  danger: 'bg-danger text-danger-foreground',
  info: 'bg-info text-info-foreground',
  neutral: 'bg-muted text-muted-foreground',
}

export const Badge = ({ tone = 'neutral', icon: Icon, className, children }: { tone?: Tone; icon?: LucideIcon; className?: string; children: ReactNode }) => (
  <span className={cn('inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>
    {Icon && <Icon className="size-3" strokeWidth={2.5} />}
    {children}
  </span>
)

const STATUS: Record<string, [Tone, LucideIcon, string?]> = {
  approved: ['success', Check], completed: ['success', Check], active: ['success', Check], connected: ['success', Check],
  running: ['info', Play], processing: ['info', Play], scheduled: ['info', Clock], authenticated: ['success', Check], created: ['warning', Clock], halted: ['danger', X], invited: ['info', Clock],
  pending: ['warning', Clock], paused: ['warning', Pause], queued: ['warning', Clock],
  rejected: ['danger', X], failed: ['danger', X], blocked: ['danger', X],
  draft: ['neutral', CircleDashed], cancelled: ['neutral', X], inactive: ['neutral', CircleDashed],
}

export function StatusBadge({ status }: { status: string }) {
  const [tone, icon, label] = STATUS[status] ?? ['neutral', CircleDashed]
  return <Badge tone={tone} icon={icon}>{label ?? status[0]!.toUpperCase() + status.slice(1)}</Badge>
}

export const OPT_IN_LABEL: Record<OptIn, string> = { opted_in: 'Opted in', no_record: 'No consent recorded', opted_out: 'Opted out' }
export const OptInBadge = ({ value }: { value: OptIn }) => {
  const [tone, icon] = ({ opted_in: ['success', Check], no_record: ['warning', CircleHelp], opted_out: ['danger', X] } as const)[value]
  return <Badge tone={tone} icon={icon}>{OPT_IN_LABEL[value]}</Badge>
}

export const Tag = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex h-6 items-center rounded-md border bg-card px-1.5 text-xs text-muted-foreground">{children}</span>
)

/** Marks anything that did not come from Meta. */
export const SampleBadge = ({ className }: { className?: string }) => (
  <span className={cn('inline-flex h-5 items-center rounded border border-dashed border-subtle/60 px-1.5 text-[11px] text-muted-foreground', className)}>Sample</span>
)
