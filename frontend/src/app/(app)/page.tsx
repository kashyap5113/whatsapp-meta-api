'use client'
import { Activity, CheckCheck, FileText, Megaphone, MessageSquare, Plus, Send, Smartphone, UserPlus, Users } from 'lucide-react'
import Link from 'next/link'
import { DeliveryBreakdown, RateBars } from '@/components/charts/breakdown'
import { ChartCard } from '@/components/charts/chart-kit'
import { TrendChart } from '@/components/charts/charts'
import { KpiCard } from '@/components/shared/kpi-card'
import { EmptyState, Loaded, PageHeader, PageSkeleton } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { useCan, useMe } from '@/hooks/use-me'
import { ago, date, num, percent, short } from '@/lib/format'
import { useActivity, useCampaigns, useOverview } from '@/lib/queries'
import { pct } from '@/lib/utils'
import type { OverviewData } from '@/types'

const ICON = { template: FileText, campaign: Megaphone, contact: UserPlus, message: CheckCheck, account: Smartphone }
const change = (now: number, before: number) => (before ? { value: ((now - before) / before) * 100 } : null)
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }

export default function Overview() {
  const { user } = useMe()
  const can = useCan()
  const overview = useOverview()
  return (
    <>
      <PageHeader title={`${greeting()}, ${user.name.split(' ')[0]}`} subtitle="Here's what's happening with your WhatsApp.">
        {can('campaigns') && <Button variant="brand" asChild><Link href="/campaigns/new"><Plus />Create Campaign</Link></Button>}
      </PageHeader>
      <Loaded query={overview} skeleton={<PageSkeleton />}>{(d) => <Dashboard data={d} />}</Loaded>
    </>
  )
}

function Dashboard({ data: { contacts, totals: now, previous: before, daily, active } }: { data: OverviewData }) {
  const can = useCan()
  const campaigns = useCampaigns(can('campaigns') || can('analytics'))
  const activity = useActivity()
  const top = (campaigns.data ?? []).filter((c) => c.status === 'completed').slice(0, 5)
  const rate = pct(now.delivered, now.sent)
  const compare = before.sent > 0 && now.sent > 0
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard label="Total contacts" value={num(contacts.now)} icon={Users} delta={change(contacts.now, contacts.before)} note={contacts.before ? 'vs 30 days ago' : undefined} />
        <KpiCard label="Messages sent" value={short(now.sent)} icon={Send} delta={compare ? change(now.sent, before.sent) : null} note={compare ? 'vs prior 30 days' : 'Last 30 days'} />
        <KpiCard label="Delivery rate" value={now.sent ? percent(rate) : '–'} icon={CheckCheck} delta={compare ? { value: rate - pct(before.delivered, before.sent), suffix: ' pts' } : null} note={compare ? 'vs prior 30 days' : 'Last 30 days'} />
        <KpiCard label="Active campaigns" value={num(active.running + active.scheduled)} icon={Megaphone} note={`${active.running} running, ${active.scheduled} scheduled`} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {now.sent ? (
          <ChartCard title="Messages sent" hint="Last 30 days" className="lg:col-span-2" head={['Date', 'Sent']} rows={[...daily].reverse().map((d) => [date(d.date), d.sent])}><TrendChart data={daily} dataKey="sent" label="Sent" height={264} /></ChartCard>
        ) : <Card className="lg:col-span-2"><CardHeader title="Messages sent" /><EmptyState icon={MessageSquare} title="No messages yet" hint="Your sending activity will appear here." /></Card>}
        <Card>
          <CardHeader title="Delivery" hint="Last 30 days" />
          {now.sent ? <CardBody><DeliveryBreakdown stats={now} /></CardBody> : <EmptyState icon={CheckCheck} title="Nothing to show yet" />}
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {(can('campaigns') || can('analytics')) && (
          <Card className="lg:col-span-2">
            <CardHeader title="Campaign performance" hint="Read rate" action={can('campaigns') && <Button variant="link" asChild><Link href="/campaigns">View all</Link></Button>} />
            {top.length ? <CardBody><RateBars rows={top.map((c) => ({ id: c.id, label: c.name, hint: `${num(c.stats.sent)} sent`, value: pct(c.stats.read, c.stats.sent) }))} /></CardBody>
              : <Loaded query={campaigns}>{() => <EmptyState icon={Megaphone} title="No finished campaigns" action={can('campaigns') && <Button asChild variant="outline"><Link href="/campaigns/new">Create Campaign</Link></Button>} />}</Loaded>}
          </Card>
        )}
        <Card>
          <CardHeader title="Recent activity" />
          <Loaded query={activity}>{(list) => list.length ? (
            <ul className="px-2.5 pb-3">
              {list.slice(0, 5).map((a) => {
                const Icon = ICON[a.type]
                return (
                  <li key={a.id}>
                    <Link href={a.href} className="flex items-start gap-3 rounded-md px-2.5 py-2.5 hover:bg-muted">
                      <Icon className="mt-0.5 size-4 shrink-0 text-subtle" strokeWidth={1.75} />
                      <span className="min-w-0"><span className="block truncate text-[13px]">{a.title}</span><span className="text-xs text-muted-foreground">{ago(a.createdAt)}</span></span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : <EmptyState icon={Activity} title="No activity yet" />}</Loaded>
        </Card>
      </div>
    </>
  )
}
