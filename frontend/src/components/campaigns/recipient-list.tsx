import { Avatar } from '@/components/ui/controls'
import { num } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface Recipient { id: string; name: string; phone: string }

/** Who a campaign goes to. The server sends the first 100 names; the rest are counted. */
export function RecipientList({ people, total, className }: { people: Recipient[]; total: number; className?: string }) {
  const more = total - people.length
  return (
    <section aria-label="Sending to" className={cn('min-w-0 overflow-hidden rounded-lg border', className)}>
      <h3 className="border-b px-4 py-2.5 text-[13px] font-medium">Sending to</h3>
      <ul tabIndex={0} aria-label="Recipients" className="max-h-64 divide-y overflow-y-auto">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
            <Avatar name={p.name} />
            <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
            <span className="shrink-0 text-muted-foreground tabular-nums">{p.phone}</span>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="border-t px-4 py-2.5 text-[13px] text-muted-foreground">and {num(more)} more</p>}
    </section>
  )
}
