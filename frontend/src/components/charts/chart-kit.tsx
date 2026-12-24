'use client'
import { ChartColumn, Table2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Tooltip } from '@/components/ui/controls'
import { num } from '@/lib/format'


export interface Series { key: string; label: string; color: string; token: string }
export const DELIVERY_SERIES = [
  { key: 'read' as const, label: 'Read', token: 'chart-read' },
  { key: 'unread' as const, label: 'Delivered, not read', token: 'chart-delivered' },
  { key: 'waiting' as const, label: 'Sent, not delivered yet', token: 'chart-waiting' },
  { key: 'failed' as const, label: 'Failed', token: 'chart-failed' },
].map((s) => ({ ...s, color: `var(--${s.token})` }))

export const Legend = ({ series }: { series: Series[] }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
    {series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: s.color }} />{s.label}</li>)}
  </ul>
)


/** A chart with a one-click table view of the same numbers. */
export function ChartCard({ title, hint, legend, className, head, rows, children }: { title: string; hint?: string; legend?: Series[]; className?: string; head: string[]; rows: Array<Array<string | number>>; children: ReactNode }) {
  const [table, setTable] = useState(false)
  return (
    <Card className={className}>
      <CardHeader
        title={title}
        hint={hint}
        action={
          <Tooltip label={table ? 'Show chart' : 'Show table'}>
            <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-2" aria-label={table ? `${title}: show chart` : `${title}: show table`} onClick={() => setTable(!table)}>
              {table ? <ChartColumn /> : <Table2 />}
            </Button>
          </Tooltip>
        }
      />
      <CardBody>
        {legend && !table && <div className="mb-3"><Legend series={legend} /></div>}
        {table ? (
          <div className="max-h-64 overflow-auto" tabIndex={0}>
            <table className="w-full text-[13px] tabular-nums">
              <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                <tr>{head.map((h, i) => <th key={h} className={`py-1.5 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr>
              </thead>
              <tbody>{rows.map((r, i) => <tr key={i} className="border-t">{r.map((v, j) => <td key={j} className={`py-1.5 ${j ? 'text-right' : ''}`}>{typeof v === 'number' ? num(v) : v}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : children}
      </CardBody>
    </Card>
  )
}
