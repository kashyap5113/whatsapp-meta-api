'use client'
import { differenceInCalendarDays, format, parseISO, subDays } from 'date-fns'
import { ChartNoAxesColumn, CheckCheck, CircleAlert, Download, Eye, MessagesSquare, Send } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { DeliveryBreakdown } from '@/components/charts/breakdown'
import { ChartCard, DELIVERY_SERIES } from '@/components/charts/chart-kit'
import { DeliveryChart, TrendChart } from '@/components/charts/charts'
import { DataTable, type Column } from '@/components/shared/data-table'
import { FilterSelect, SimpleSelect } from '@/components/shared/filters'
import { KpiCard } from '@/components/shared/kpi-card'
import { EmptyState, Loaded, PageHeader, PageSkeleton } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { downloadCsv } from '@/lib/csv'
import { date, num, percent, short } from '@/lib/format'
import { useCampaigns, useReport } from '@/lib/queries'
import { cn, pct } from '@/lib/utils'
import type { DeliveryStats, Report } from '@/types'

type Row = DeliveryStats & { id: string; name: string }
const key = (d: Date) => format(d, 'yyyy-MM-dd')
const lastDays = (n: number) => ({ from: key(subDays(new Date(), n - 1)), to: key(new Date()) })

const rateColumns = (first: string): Column<Row>[] => [
  { key: 'name', header: first, sort: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> },
  { key: 'sent', header: 'Sent', align: 'right', sort: (r) => r.sent, cell: (r) => num(r.sent) },
  { key: 'delivered', header: 'Delivered', align: 'right', className: 'hidden sm:table-cell', sort: (r) => pct(r.delivered, r.sent), cell: (r) => percent(pct(r.delivered, r.sent)) },
  { key: 'read', header: 'Read', align: 'right', sort: (r) => pct(r.read, r.sent), cell: (r) => percent(pct(r.read, r.sent)) },
  { key: 'failed', header: 'Failed', align: 'right', className: 'hidden sm:table-cell', sort: (r) => r.failed, cell: (r) => num(r.failed) },
]
const CAMPAIGN = rateColumns('Campaign'), TEMPLATE = rateColumns('Template')

export default function Analytics() {
  const [preset, setPreset] = useState('30')
  const [custom, setCustom] = useState(lastDays(14))
  const [campaign, setCampaign] = useState('all')
  const today = key(new Date())
  const picked = preset === 'custom' ? custom : lastDays(Number(preset))
  const valid = !!picked.from && !!picked.to && picked.from <= picked.to && differenceInCalendarDays(parseISO(picked.to), parseISO(picked.from)) <= 366
  const { from, to } = valid ? picked : lastDays(14)
  const report = useReport(from, to, campaign)
  const campaigns = useCampaigns().data ?? []

  const exportCsv = () => {
    downloadCsv(`analytics-${from}-to-${to}.csv`, ['Date', 'Sent', 'Delivered', 'Read', 'Failed'], report.data!.daily.map((d) => [d.date, d.sent, d.delivered, d.read, d.failed]))
    toast.success('Report exported')
  }
  return (
    <>
      <PageHeader title="Analytics"><Button variant="outline" disabled={!report.data?.totals.sent} onClick={exportCsv}><Download />Export CSV</Button></PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SimpleSelect label="Date range" className="w-auto min-w-36" value={preset} onChange={setPreset} options={[{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: 'custom', label: 'Custom range' }]} />
        {preset === 'custom' && <>
          <Input type="date" aria-label="From" className="w-auto" max={custom.to || today} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
          <span className="text-[13px] text-muted-foreground">to</span>
          <Input type="date" aria-label="To" className="w-auto" min={custom.from} max={today} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
          {!valid && <span role="alert" className="text-xs text-danger-foreground">Choose a range of up to one year</span>}
        </>}
        <FilterSelect label="Campaign" all="All messages" value={campaign} onChange={setCampaign} options={campaigns.filter((c) => c.stats.sent).map((c) => ({ value: c.id, label: c.name }))} />
      </div>
      <Loaded query={report} skeleton={<PageSkeleton />}>
        {(r) => r.totals.sent ? <div className={cn('transition-opacity', report.isPlaceholderData && 'opacity-60')}><Charts report={r} to={to} all={campaign === 'all'} /></div>
          : <Card><EmptyState icon={ChartNoAxesColumn} title="No messages in this period" hint="Try a longer date range." action={(preset !== '90' || campaign !== 'all') && <Button variant="outline" onClick={() => { setPreset('90'); setCampaign('all') }}>Show last 90 days</Button>} /></Card>}
      </Loaded>
    </>
  )
}

function Charts({ report: { totals: t, received, daily, campaigns, templates, growth }, to, all }: { report: Report; to: string; all: boolean }) {
  const share = (n: number) => `${percent(pct(n, t.sent))} of sent`
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="Total messages" value={short(t.sent + received)} icon={MessagesSquare} note={all ? 'sent and received' : 'in this campaign'} />
        <KpiCard label="Sent" value={short(t.sent)} icon={Send} note={`${short(Math.round(t.sent / daily.length))} per day`} />
        <KpiCard label="Delivered" value={short(t.delivered)} icon={CheckCheck} note={share(t.delivered)} />
        <KpiCard label="Read" value={short(t.read)} icon={Eye} note={share(t.read)} />
        <KpiCard label="Failed" value={short(t.failed)} icon={CircleAlert} note={share(t.failed)} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <ChartCard title="Messages by day" className="lg:col-span-2" legend={DELIVERY_SERIES} head={['Date', 'Sent', 'Delivered', 'Read', 'Failed']} rows={[...daily].reverse().map((d) => [date(d.date), d.sent, d.delivered, d.read, d.failed])}><DeliveryChart data={daily} /></ChartCard>
        <Card><CardHeader title="Delivery" /><CardBody><DeliveryBreakdown stats={t} /></CardBody></Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Campaign performance" /><DataTable label="Campaign performance" rows={campaigns} columns={CAMPAIGN} pageSize={6} initialSort={{ key: 'sent', desc: true }} empty={<EmptyState icon={ChartNoAxesColumn} title="No campaigns in this period" />} /></Card>
        <Card><CardHeader title="Template performance" /><DataTable label="Template performance" rows={templates} columns={TEMPLATE} pageSize={6} initialSort={{ key: 'sent', desc: true }} empty={<EmptyState icon={ChartNoAxesColumn} title="No templates in this period" />} /></Card>
      </div>
      <ChartCard title="Contact growth" hint={`${num(growth.at(-1)!.contacts)} contacts on ${format(parseISO(to), 'd MMM')}`} className="mt-4" head={['Date', 'Contacts']} rows={[...growth].reverse().map((d) => [date(d.date), d.contacts])}><TrendChart data={growth} dataKey="contacts" label="Contacts" color="chart-delivered" height={220} /></ChartCard>
    </>
  )
}
