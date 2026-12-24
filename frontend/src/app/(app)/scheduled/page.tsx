'use client'
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns'
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { StatusBadge } from '@/components/shared/badges'
import { DataTable, type Column } from '@/components/shared/data-table'
import { Field } from '@/components/shared/field'
import { FilterSelect, SimpleSelect } from '@/components/shared/filters'
import { DetailRow, EmptyState, Loaded, Notice, PageHeader } from '@/components/shared/page'
import { WhatsAppPreview } from '@/components/whatsapp/preview'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, SheetContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCampaignActions } from '@/components/campaigns/use-campaign-actions'
import { useAction } from '@/hooks/use-action'
import { api, firstMessage } from '@/lib/api'
import { num } from '@/lib/format'
import { useCampaigns, useTemplates } from '@/lib/queries'
import { fromZoned, timezoneOptions, toZoned, zonedLabel } from '@/lib/timezone'
import { cn } from '@/lib/utils'
import type { Campaign } from '@/types'

/** A campaign with a send time. The backend sends it; this page only shows and moves it. */
type ScheduledMessage = Omit<Campaign, 'status' | 'scheduledAt'> & { status: string; scheduledAt: string }

const DOT: Record<string, string> = { scheduled: 'bg-chart-delivered', processing: 'bg-chart-delivered', paused: 'bg-warning-foreground', completed: 'bg-chart-read', failed: 'bg-chart-failed', cancelled: 'bg-subtle' }

function EditDialog({ item, onClose }: { item: ScheduledMessage | null; onClose: () => void }) {
  return <Dialog open={!!item} onOpenChange={(o) => !o && onClose()}><DialogContent>{item && <EditForm key={item.id} item={item} onClose={onClose} />}</DialogContent></Dialog>
}
function EditForm({ item, onClose }: { item: ScheduledMessage; onClose: () => void }) {
  const { pending, run } = useAction()
  const start = toZoned(item.scheduledAt, item.timezone)
  const [day, setDay] = useState(start.date)
  const [clock, setClock] = useState(start.time)
  const [tz, setTz] = useState(item.timezone)
  const [error, setError] = useState('')
  const save = () => {
    if (!day || !clock) return setError('Choose a date and time')
    const at = fromZoned(day, clock, tz)
    if (Date.parse(at) < Date.now() + 60_000) return setError('Choose a time in the future')
    void run(() => api.patch(`campaigns/${item.id}`, { scheduledAt: at, timezone: tz }), { refresh: ['campaigns'], success: 'Schedule updated', done: onClose, failed: (e) => { const m = firstMessage(e.fields); if (m) setError(m); return !!m } })
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} noValidate>
      <DialogHeader title="Change schedule" description={item.name} />
      <DialogBody className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date" error={error}><Input type="date" value={day} onChange={(e) => { setDay(e.target.value); setError('') }} /></Field>
          <Field label="Time"><Input type="time" value={clock} onChange={(e) => { setClock(e.target.value); setError('') }} /></Field>
        </div>
        <Field label="Timezone"><SimpleSelect value={tz} onChange={setTz} options={[...new Set([item.timezone, ...timezoneOptions()])]} /></Field>
      </DialogBody>
      <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" loading={pending}>Save</Button></DialogFooter>
    </form>
  )
}

function MonthView({ items, onOpen }: { items: ScheduledMessage[]; onOpen: (id: string) => void }) {
  const [month, setMonth] = useState(startOfMonth(new Date()))
  const days = eachDayOfInterval({ start: startOfWeek(month, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) })
  const byDay = useMemo(() => {
    const map = new Map<string, ScheduledMessage[]>()
    for (const i of [...items].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))) {
      const k = format(new Date(i.scheduledAt), 'yyyy-MM-dd')
      map.set(k, [...(map.get(k) ?? []), i])
    }
    return map
  }, [items])
  return (
    <Card>
      <div className="flex items-center gap-1 px-4 py-3">
        <h2 className="mr-auto text-sm font-medium">{format(month, 'MMMM yyyy')}</h2>
        <Button variant="ghost" size="sm" onClick={() => setMonth(startOfMonth(new Date()))}>Today</Button>
        <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight /></Button>
      </div>
      <div className="grid grid-cols-7 border-y text-center text-xs text-muted-foreground">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="py-2">{d}</div>)}</div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => (
          <div key={d.toISOString()} className={cn('min-h-20 min-w-0 border-b p-1 sm:min-h-26 sm:p-1.5', i % 7 !== 6 && 'border-r', i >= days.length - 7 && 'border-b-0', !isSameMonth(d, month) && 'bg-muted/40')}>
            <span className={cn('flex size-6 items-center justify-center rounded-full text-xs tabular-nums', !isSameMonth(d, month) && 'text-muted-foreground', isToday(d) && 'bg-primary font-medium text-primary-foreground')}>{format(d, 'd')}</span>
            <div className="mt-1 grid gap-1">
              {(byDay.get(format(d, 'yyyy-MM-dd')) ?? []).map((m) => (
                <button key={m.id} onClick={() => onOpen(m.id)} aria-label={`${m.name}, ${m.status}`} className="flex min-w-0 items-center gap-1.5 rounded-md bg-muted px-1.5 py-1 text-left text-xs hover:bg-border">
                  <span className={cn('size-1.5 shrink-0 rounded-full', DOT[m.status])} /><span className={cn('hidden truncate sm:inline', m.status === 'cancelled' && 'text-muted-foreground line-through')}>{m.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

export default function Scheduled() {
  const list = useCampaigns()
  const templates = useTemplates().data ?? []
  const { cancel } = useCampaignActions()
  const scheduled = useMemo(() => (list.data ?? []).filter((c) => c.scheduledAt).map((c): ScheduledMessage => ({ ...c, scheduledAt: c.scheduledAt!, status: c.status === 'running' ? 'processing' : c.status })), [list.data])
  const [view, setView] = useState('calendar')
  const [status, setStatus] = useState('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<ScheduledMessage | null>(null)
  const items = useMemo(() => scheduled.filter((s) => status === 'all' || s.status === status), [scheduled, status])
  const open = scheduled.find((s) => s.id === openId)
  const template = templates.find((t) => t.id === open?.template)

  const columns: Column<ScheduledMessage>[] = [
    { key: 'name', header: 'Message', sort: (s) => s.name, cell: (s) => <span className="font-medium">{s.name}</span> },
    { key: 'status', header: 'Status', sort: (s) => s.status, cell: (s) => <StatusBadge status={s.status} /> },
    { key: 'template', header: 'Template', className: 'hidden lg:table-cell', cell: (s) => <span className="text-muted-foreground">{templates.find((t) => t.id === s.template)?.name ?? 'Deleted template'}</span> },
    { key: 'recipients', header: 'Recipients', align: 'right', className: 'hidden sm:table-cell', sort: (s) => s.recipientCount, cell: (s) => num(s.recipientCount) },
    { key: 'time', header: 'Send time', sort: (s) => Date.parse(s.scheduledAt), cell: (s) => <span className="whitespace-nowrap text-muted-foreground">{zonedLabel(s.scheduledAt, s.timezone)}</span> },
  ]
  const none = <EmptyState icon={CalendarClock} title={scheduled.length ? 'Nothing with this status' : 'Nothing scheduled'} action={scheduled.length ? <Button variant="outline" onClick={() => setStatus('all')}>Show all</Button> : <Button asChild><Link href="/campaigns/new">Schedule a campaign</Link></Button>} />

  return (
    <>
      <PageHeader title="Scheduled messages"><Button variant="brand" asChild><Link href="/campaigns/new"><Plus />Schedule message</Link></Button></PageHeader>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Tabs value={view} onValueChange={setView}><TabsList><TabsTrigger value="calendar">Calendar</TabsTrigger><TabsTrigger value="list">List</TabsTrigger></TabsList></Tabs>
        <FilterSelect label="Status" all="All statuses" value={status} onChange={setStatus} options={['scheduled', 'processing', 'paused', 'completed', 'failed', 'cancelled'].map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1) }))} />
      </div>
      <Loaded query={list}>{() => view === 'calendar' ? <MonthView items={items} onOpen={setOpenId} /> : <Card><DataTable label="Scheduled messages" rows={items} columns={columns} onRowClick={(s) => setOpenId(s.id)} initialSort={{ key: 'time', desc: true }} empty={none} /></Card>}</Loaded>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent title="Scheduled message">
          {open && (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <h2 className="pr-8 font-medium">{open.name}</h2>
                <div className="mt-2 mb-4"><StatusBadge status={open.status} /></div>
                {open.error && <div className="mb-4"><Notice tone="danger">{open.error}</Notice></div>}
                {template && <WhatsAppPreview template={template} />}
                <dl className="mt-4 divide-y">
                  <DetailRow label="Send time">{zonedLabel(open.scheduledAt, open.timezone)}</DetailRow>
                  <DetailRow label="Timezone">{open.timezone}</DetailRow>
                  <DetailRow label="Recipients">{num(open.recipientCount)}</DetailRow>
                  <DetailRow label="Template">{template?.name ?? 'Deleted template'}</DetailRow>
                </dl>
              </div>
              {open.status === 'scheduled' && (
                <div className="flex gap-2 border-t p-4">
                  <Button variant="outline" className="flex-1 text-danger-foreground" onClick={() => void cancel(open)}>Cancel message</Button>
                  <Button className="flex-1" onClick={() => setEditing(open)}>Change schedule</Button>
                </div>
              )}
            </>
          )}
        </SheetContent>
      </Dialog>
      <EditDialog item={editing} onClose={() => setEditing(null)} />
    </>
  )
}
