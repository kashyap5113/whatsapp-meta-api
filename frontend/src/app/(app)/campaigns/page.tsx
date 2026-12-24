'use client'
import { CircleX, Ellipsis, Megaphone, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { audienceLabel } from '@/components/campaigns/audience'
import { DeliveryBreakdown } from '@/components/charts/breakdown'
import { StatusBadge } from '@/components/shared/badges'
import { DataTable, type Column } from '@/components/shared/data-table'
import { FilterBar, FilterSelect, SearchInput } from '@/components/shared/filters'
import { DetailRow, EmptyState, Loaded, Notice, PageHeader } from '@/components/shared/page'
import { WhatsAppPreview } from '@/components/whatsapp/preview'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, SheetContent } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useCampaignActions } from '@/components/campaigns/use-campaign-actions'
import { num, percent } from '@/lib/format'
import { zonedLabel } from '@/lib/timezone'
import { pct } from '@/lib/utils'
import { useCampaigns, useTemplates } from '@/lib/queries'
import type { Campaign } from '@/types'

const can = {
  pause: (c: Campaign) => ['running', 'scheduled'].includes(c.status),
  resume: (c: Campaign) => c.status === 'paused',
  cancel: (c: Campaign) => ['running', 'scheduled', 'paused'].includes(c.status),
  remove: (c: Campaign) => ['completed', 'cancelled', 'failed'].includes(c.status),
}

export default function Campaigns() {
  const params = useSearchParams()
  const list = useCampaigns()
  const campaigns = list.data ?? []
  const templates = useTemplates().data ?? []
  const { pending, pause, resume, cancel, remove: del } = useCampaignActions(() => setOpenId(null))
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [status, setStatus] = useState('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const open = campaigns.find((c) => c.id === openId)
  const template = templates.find((t) => t.id === open?.template)
  const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? 'Deleted template'

  const linked = params.get('q')
  const [seen, setSeen] = useState(linked)
  if (linked !== seen) { setSeen(linked); if (linked) setQuery(linked) }
  const rows = useMemo(() => campaigns.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()) && (status === 'all' || c.status === status)), [campaigns, query, status])

  const columns: Column<Campaign>[] = [
    { key: 'name', header: 'Campaign', sort: (c) => c.name, cell: (c) => <span className="font-medium whitespace-nowrap">{c.name}</span> },
    { key: 'status', header: 'Status', sort: (c) => c.status, cell: (c) => <StatusBadge status={c.status} /> },
    { key: 'template', header: 'Template', className: 'hidden lg:table-cell', cell: (c) => <span className="text-muted-foreground">{templateName(c.template)}</span> },
    { key: 'recipients', header: 'Recipients', align: 'right', className: 'hidden sm:table-cell', sort: (c) => c.recipientCount, cell: (c) => num(c.recipientCount) },
    { key: 'time', header: 'Send time', className: 'hidden md:table-cell', sort: (c) => (c.scheduledAt ? Date.parse(c.scheduledAt) : Date.parse(c.createdAt)), cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.scheduledAt ? zonedLabel(c.scheduledAt, c.timezone) : 'Immediately'}</span> },
    { key: 'rate', header: 'Delivered', align: 'right', sort: (c) => pct(c.stats.delivered, c.stats.sent), cell: (c) => (c.stats.sent ? percent(pct(c.stats.delivered, c.stats.sent)) : <span className="text-muted-foreground">–</span>) },
    { key: 'actions', header: '', align: 'right', cell: (c) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpenId(c.id)}><Megaphone />View details</DropdownMenuItem>
          {can.pause(c) && <DropdownMenuItem onSelect={() => void pause(c)}><Pause />Pause</DropdownMenuItem>}
          {can.resume(c) && <DropdownMenuItem onSelect={() => void resume(c)}><Play />Resume</DropdownMenuItem>}
          {(can.cancel(c) || can.remove(c)) && <DropdownMenuSeparator />}
          {can.cancel(c) && <DropdownMenuItem destructive onSelect={() => void cancel(c)}><CircleX />Cancel campaign</DropdownMenuItem>}
          {can.remove(c) && <DropdownMenuItem destructive onSelect={() => void del(c)}><Trash2 />Delete</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    ) },
  ]

  return (
    <>
      <PageHeader title="Campaigns"><Button variant="brand" asChild><Link href="/campaigns/new"><Plus />Create Campaign</Link></Button></PageHeader>
      <Card>
        <FilterBar>
          <SearchInput value={query} onChange={setQuery} placeholder="Search campaigns" />
          <FilterSelect label="Status" all="All statuses" value={status} onChange={setStatus} options={['running', 'scheduled', 'paused', 'completed', 'cancelled', 'failed'].map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1) }))} />
        </FilterBar>
        <div className="border-t">
          <Loaded query={list}>{() => <DataTable label="Campaigns" rows={rows} columns={columns} onRowClick={(c) => setOpenId(c.id)}
            empty={campaigns.length
              ? <EmptyState icon={Megaphone} title="No matching campaigns" action={<Button variant="outline" onClick={() => { setQuery(''); setStatus('all') }}>Clear filters</Button>} />
              : <EmptyState icon={Megaphone} title="No campaigns yet" hint="Send one approved message to many contacts." action={<Button asChild><Link href="/campaigns/new">Create Campaign</Link></Button>} />} />}</Loaded>
        </div>
      </Card>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent title="Campaign details">
          {open && (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <h2 className="pr-8 font-medium">{open.name}</h2>
                {open.description && <p className="text-[13px] text-muted-foreground">{open.description}</p>}
                <div className="mt-2 mb-5"><StatusBadge status={open.status} /></div>
                {open.error && <div className="mb-5"><Notice tone="danger">{open.error}</Notice></div>}
                {open.stats.sent > 0 && <div className="mb-5"><DeliveryBreakdown stats={open.stats} /></div>}
                {template && <WhatsAppPreview template={template} values={open.variables.map((x, i) => (x.source === 'text' ? x.value : (template.examples[i] ?? 'Name')))} />}
                <dl className="mt-4 divide-y">
                  <DetailRow label="Audience">{audienceLabel(open.audience)}</DetailRow>
                  <DetailRow label="Recipients">{num(open.recipientCount)}</DetailRow>
                  <DetailRow label="Template">{templateName(open.template)}</DetailRow>
                  <DetailRow label="Send time">{open.scheduledAt ? zonedLabel(open.scheduledAt, open.timezone) : 'Immediately'}</DetailRow>
                  {open.scheduledAt && <DetailRow label="Timezone">{open.timezone}</DetailRow>}
                </dl>
              </div>
              {can.cancel(open) && (
                <div className="flex gap-2 border-t p-4">
                  <Button variant="outline" className="flex-1 text-danger-foreground" onClick={() => void cancel(open)}>Cancel campaign</Button>
                  {can.resume(open) ? <Button className="flex-1" loading={pending} onClick={() => void resume(open)}><Play />Resume</Button> : <Button className="flex-1" loading={pending} onClick={() => void pause(open)}><Pause />Pause</Button>}
                </div>
              )}
            </>
          )}
        </SheetContent>
      </Dialog>
    </>
  )
}
