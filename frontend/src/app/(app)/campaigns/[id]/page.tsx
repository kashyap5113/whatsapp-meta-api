'use client'
import { ArrowLeft, CheckCheck, CircleX, Eye, MessageSquareReply, Pause, Play, Send, Trash2, TriangleAlert, Users } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { audienceLabel } from '@/components/campaigns/audience'
import { can, useCampaignActions } from '@/components/campaigns/use-campaign-actions'
import { DeliveryBreakdown } from '@/components/charts/breakdown'
import { Badge, StatusBadge } from '@/components/shared/badges'
import { DataTable, type Column } from '@/components/shared/data-table'
import { FilterBar, FilterSelect, SearchInput } from '@/components/shared/filters'
import { KpiCard } from '@/components/shared/kpi-card'
import { DetailRow, EmptyState, Loaded, Notice, PageHeader, PageSkeleton } from '@/components/shared/page'
import { WhatsAppPreview } from '@/components/whatsapp/preview'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Avatar } from '@/components/ui/controls'
import { useCan, useDebounced } from '@/hooks/use-me'
import { dateTime, num, percent } from '@/lib/format'
import { useCampaign, useCampaignRecipients, useGroups, useTemplates } from '@/lib/queries'
import { zonedLabel } from '@/lib/timezone'
import { cn, pct } from '@/lib/utils'
import type { CampaignDetail, CampaignRecipient } from '@/types'

const SIZE = 12
const RESULT = {
  read: ['success', 'Seen'], delivered: ['info', 'Delivered'], sent: ['neutral', 'Sent, not delivered yet'],
  failed: ['danger', 'Failed'], waiting: ['warning', 'Waiting to send'], skipped: ['neutral', 'Not sent, no consent or blocked'],
} as const

export default function CampaignResults() {
  const { id } = useParams<{ id: string }>()
  return <Loaded query={useCampaign(id)} skeleton={<PageSkeleton />}>{(c) => <Results campaign={c} />}</Loaded>
}

function Results({ campaign: c }: { campaign: CampaignDetail }) {
  const router = useRouter()
  const allowed = useCan()('campaigns')
  const { pending, pause, resume, cancel, remove } = useCampaignActions(() => router.push('/campaigns'))
  const template = (useTemplates().data ?? []).find((t) => t.id === c.template)
  const groups = useGroups().data ?? []
  const { stats: s, results: r } = c
  const share = (n: number) => (s.sent ? `${percent(pct(n, s.sent))} of sent` : undefined)
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-2"><Button variant="ghost" size="icon-sm" asChild><Link href="/campaigns" aria-label="Back to campaigns"><ArrowLeft /></Link></Button>{c.name}<StatusBadge status={c.status} /></span>}
        subtitle={c.description || undefined}
      >
        {allowed && <>
          {can.pause(c) && <Button variant="outline" loading={pending} onClick={() => void pause(c)}><Pause />Pause</Button>}
          {can.resume(c) && <Button variant="outline" loading={pending} onClick={() => void resume(c)}><Play />Resume</Button>}
          {can.cancel(c) && <Button variant="outline" className="text-danger-foreground" onClick={() => void cancel(c)}><CircleX />Cancel campaign</Button>}
          {can.remove(c) && <Button variant="outline" className="text-danger-foreground" onClick={() => void remove(c)}><Trash2 />Delete</Button>}
        </>}
      </PageHeader>
      {c.error && <div className="mb-4"><Notice tone="danger">{c.error}</Notice></div>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Recipients" value={num(c.recipientCount)} icon={Users} note={r.waiting ? `${num(r.waiting)} waiting to send` : r.skipped ? `${num(r.skipped)} not sent` : undefined} />
        <KpiCard label="Sent" value={num(s.sent)} icon={Send} note={s.failed ? `Includes ${num(s.failed)} failed` : undefined} />
        <KpiCard label="Delivered" value={num(s.delivered)} icon={CheckCheck} note={share(s.delivered)} />
        <KpiCard label="Seen" value={num(s.read)} icon={Eye} note={share(s.read)} />
        <KpiCard label="Replied" value={num(r.replied)} icon={MessageSquareReply} note="Within 7 days" />
        <KpiCard label="Failed" value={num(s.failed)} icon={TriangleAlert} note={share(s.failed)} />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {allowed ? <Recipients id={c.id} /> : <div />}
        <div className="grid gap-4">
          {s.sent > 0 && <Card className="p-5"><DeliveryBreakdown stats={s} /></Card>}
          <Card className="p-5">
            {template && <WhatsAppPreview template={template} values={c.variables.map((x, i) => (x.source === 'text' ? x.value : (template.examples[i] ?? 'Name')))} />}
            <dl className="mt-2 divide-y">
              <DetailRow label="Audience">{audienceLabel(c.audience, groups)}</DetailRow>
              <DetailRow label="Template">{template?.name ?? 'Deleted template'}</DetailRow>
              <DetailRow label="Send time">{c.scheduledAt ? `${zonedLabel(c.scheduledAt, c.timezone)} (${c.timezone})` : 'Immediately'}</DetailRow>
              {c.startedAt && <DetailRow label="Started">{dateTime(c.startedAt)}</DetailRow>}
              {c.finishedAt && <DetailRow label="Finished">{dateTime(c.finishedAt)}</DetailRow>}
            </dl>
          </Card>
        </div>
      </div>
    </>
  )
}

function Recipients({ id }: { id: string }) {
  const router = useRouter()
  const inbox = useCan()('inbox')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const slow = useDebounced(q.trim())
  const list = useCampaignRecipients(id, { q: slow, status, page: page + 1, pageSize: SIZE })
  const filtered = !!slow || status !== 'all'
  const columns: Column<CampaignRecipient>[] = [
    { key: 'name', header: 'Name', cell: (x) => <div className="flex items-center gap-3"><Avatar name={x.name} /><div><p className="font-medium">{x.name}</p><p className="text-xs text-muted-foreground tabular-nums">{x.phone}</p></div></div> },
    { key: 'status', header: 'Status', cell: (x) => (
      <div><span className="flex flex-wrap gap-1"><Badge tone={RESULT[x.status][0]}>{RESULT[x.status][1]}</Badge>{x.replied && <Badge tone="success">Replied</Badge>}</span>{x.error && <p className="mt-1 max-w-80 text-xs text-danger-foreground">{x.error}</p>}</div>
    ) },
    { key: 'time', header: 'Updated', align: 'right', className: 'hidden sm:table-cell', cell: (x) => <span className="whitespace-nowrap text-muted-foreground">{x.statusAt ? dateTime(x.statusAt) : '–'}</span> },
  ]
  return (
    <Card className="min-w-0">
      <CardHeader title="Recipients" />
      <FilterBar>
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(0) }} placeholder="Search name or number" />
        <FilterSelect label="Status" all="Everyone" value={status} onChange={(v) => { setStatus(v); setPage(0) }} options={[
          { value: 'delivered', label: 'Delivered' }, { value: 'read', label: 'Seen' }, { value: 'replied', label: 'Replied' }, { value: 'sent', label: 'Not delivered yet' },
          { value: 'failed', label: 'Failed' }, { value: 'waiting', label: 'Waiting to send' }, { value: 'skipped', label: 'Not sent' },
        ]} />
      </FilterBar>
      <div className={cn('border-t transition-opacity', list.isPlaceholderData && 'opacity-60')}>
        <Loaded query={list}>{({ results, count }) => (
          <DataTable label="Recipients" rows={results} columns={columns} pageSize={SIZE} onRowClick={inbox ? (x) => x.conversation && router.push(`/inbox/${x.conversation}`) : undefined}
            server={{ count, page, onPage: setPage, sort: { key: 'name', desc: false }, onSort: () => {} }}
            empty={<EmptyState icon={Users} title={filtered ? 'No one matches' : 'Nothing sent yet'} hint={filtered ? undefined : 'People appear here when the campaign starts.'} />} />
        )}</Loaded>
      </div>
    </Card>
  )
}
