'use client'
import { ChartNoAxesColumn, CircleX, Ellipsis, Megaphone, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { StatusBadge } from '@/components/shared/badges'
import { DataTable, type Column } from '@/components/shared/data-table'
import { FilterBar, FilterSelect, SearchInput } from '@/components/shared/filters'
import { EmptyState, Loaded, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { can, useCampaignActions } from '@/components/campaigns/use-campaign-actions'
import { num, percent } from '@/lib/format'
import { zonedLabel } from '@/lib/timezone'
import { pct } from '@/lib/utils'
import { useCampaigns, useTemplates } from '@/lib/queries'
import type { Campaign } from '@/types'

export default function Campaigns() {
  const params = useSearchParams()
  const router = useRouter()
  const show = (c: Campaign) => router.push(`/campaigns/${c.id}`)
  const list = useCampaigns()
  const campaigns = list.data ?? []
  const templates = useTemplates().data ?? []
  const { pause, resume, cancel, remove: del } = useCampaignActions()
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [status, setStatus] = useState('all')
  const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? 'Deleted template'

  const linked = params.get('q')
  const [seen, setSeen] = useState(linked)
  if (linked !== seen) { setSeen(linked); if (linked) setQuery(linked) }
  const rows = useMemo(() => campaigns.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()) && (status === 'all' || c.status === status)), [campaigns, query, status])

  const columns: Column<Campaign>[] = [
    { key: 'name', header: 'Campaign', sort: (c) => c.name, cell: (c) => <Link href={`/campaigns/${c.id}`} className="font-medium whitespace-nowrap hover:underline">{c.name}</Link> },
    { key: 'status', header: 'Status', sort: (c) => c.status, cell: (c) => <StatusBadge status={c.status} /> },
    { key: 'template', header: 'Template', className: 'hidden lg:table-cell', cell: (c) => <span className="text-muted-foreground">{templateName(c.template)}</span> },
    { key: 'recipients', header: 'Recipients', align: 'right', className: 'hidden sm:table-cell', sort: (c) => c.recipientCount, cell: (c) => num(c.recipientCount) },
    { key: 'time', header: 'Send time', className: 'hidden md:table-cell', sort: (c) => (c.scheduledAt ? Date.parse(c.scheduledAt) : Date.parse(c.createdAt)), cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.scheduledAt ? zonedLabel(c.scheduledAt, c.timezone) : 'Immediately'}</span> },
    { key: 'rate', header: 'Delivered', align: 'right', sort: (c) => pct(c.stats.delivered, c.stats.sent), cell: (c) => (c.stats.sent ? percent(pct(c.stats.delivered, c.stats.sent)) : <span className="text-muted-foreground">–</span>) },
    { key: 'seen', header: 'Seen', align: 'right', className: 'hidden sm:table-cell', sort: (c) => pct(c.stats.read, c.stats.sent), cell: (c) => (c.stats.sent ? percent(pct(c.stats.read, c.stats.sent)) : <span className="text-muted-foreground">–</span>) },
    { key: 'actions', header: '', align: 'right', cell: (c) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => show(c)}><ChartNoAxesColumn />View results</DropdownMenuItem>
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
          <Loaded query={list}>{() => <DataTable label="Campaigns" rows={rows} columns={columns} onRowClick={show}
            empty={campaigns.length
              ? <EmptyState icon={Megaphone} title="No matching campaigns" action={<Button variant="outline" onClick={() => { setQuery(''); setStatus('all') }}>Clear filters</Button>} />
              : <EmptyState icon={Megaphone} title="No campaigns yet" hint="Send one approved message to many contacts." action={<Button asChild><Link href="/campaigns/new">Create Campaign</Link></Button>} />} />}</Loaded>
        </div>
      </Card>
    </>
  )
}
