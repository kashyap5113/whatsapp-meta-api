'use client'
import { Bot, BookUser, CheckCheck, CircleAlert, FileText, Megaphone, MessageSquare, Send, Upload, UserPlus, Users } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { DeliveryBreakdown, RateBars } from '@/components/charts/breakdown'
import { ChartCard } from '@/components/charts/chart-kit'
import { ACTIVITY_SERIES, ActivityChart } from '@/components/charts/charts'
import { ContactDialog } from '@/components/contacts/contact-dialog'
import { ImportDialog } from '@/components/contacts/import-dialog'
import { EmptyState, Loaded, PageHeader, PageSkeleton } from '@/components/shared/page'
import { StatCard } from '@/components/shared/stat-card'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Avatar } from '@/components/ui/controls'
import { useCan, useConnection, useMe } from '@/hooks/use-me'
import { chatStamp, date, num, short } from '@/lib/format'
import { useBilling, useCampaigns, useConversations, useOverview } from '@/lib/queries'
import { cn, pct } from '@/lib/utils'
import type { OverviewData } from '@/types'

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }
const count = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`

export default function Overview() {
  const { user } = useMe()
  const can = useCan()
  const overview = useOverview()
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const d = overview.data
  return (
    <>
      <PageHeader title={<span className="text-2xl font-semibold">{greeting()}, {user.name.split(' ')[0]} <span aria-hidden>👋</span></span>} subtitle={d ? `${count(d.daily.at(-1)?.sent ?? 0, 'message')} sent today · ${count(d.contacts.now, 'contact')}` : ' '}>
        {can('contacts') && <Button variant="outline" onClick={() => setAdding(true)}><UserPlus />New Contact</Button>}
        {can('campaigns') && <Button variant="brand" asChild><Link href="/campaigns/new"><Megaphone />New Campaign</Link></Button>}
      </PageHeader>
      <PlanBanner />
      <SetupBanner />
      <Loaded query={overview} skeleton={<PageSkeleton />}>{(data) => <Dashboard data={data} onImport={() => setImporting(true)} />}</Loaded>
      <ContactDialog open={adding} onOpenChange={setAdding} />
      <ImportDialog open={importing} onOpenChange={setImporting} />
    </>
  )
}

/** Only shown when paid plans are set up and this workspace has none. */
function PlanBanner() {
  const { data } = useBilling(useCan()('integrations'))
  if (!data?.configured || !data.plans.length || ['active', 'authenticated'].includes(data.subscription?.status ?? '')) return null
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-linear-to-r from-[#0c5c4c] to-[#0f7a5a] px-5 py-4 text-white">
      <div><p className="font-semibold">You have no active plan</p><p className="text-[13px] text-white/85">Choose a plan to subscribe. You can cancel anytime.</p></div>
      <Button asChild className="bg-white text-[#0c5c4c] hover:bg-white/90"><Link href="/settings/billing">See plans</Link></Button>
    </div>
  )
}

function SetupBanner() {
  const { status, error } = useConnection()
  if (status === 'connected' || status === 'checking') return null
  const broken = status === 'error'
  return (
    <div role="status" className="mb-4 rounded-2xl border bg-card px-5 py-4 shadow-card">
      <p className="flex items-center gap-2 font-medium text-warning-foreground"><CircleAlert className="size-4" />{broken ? 'WhatsApp needs attention' : 'WhatsApp setup incomplete'}</p>
      <p className="mt-1 text-[13px] text-muted-foreground">{broken ? error : 'Connect your WhatsApp Business number to start sending messages.'}</p>
      <Button asChild className="mt-3"><Link href="/accounts">{broken ? 'Check connection' : 'Complete setup'}</Link></Button>
    </div>
  )
}

function Dashboard({ data: { contacts, totals, daily, growth, campaigns, bots, active }, onImport }: { data: OverviewData; onImport: () => void }) {
  const can = useCan()
  const recent = daily.slice(-14)
  const showCampaigns = can('campaigns') || can('analytics')
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Messages sent" value={short(totals.sent)} note="Last 30 days" icon={Send} tint="green" trend={recent.map((d) => d.sent)} href={can('analytics') ? '/analytics' : undefined} />
        <StatCard label="Contacts" value={num(contacts.now)} note={`${num(contacts.week)} new this week`} icon={Users} tint="blue" trend={growth.slice(-14).map((d) => d.contacts)} href={can('contacts') ? '/contacts' : undefined} />
        <StatCard label="Campaigns" value={num(campaigns)} note={active.running + active.scheduled ? `${num(active.running)} running, ${num(active.scheduled)} scheduled` : 'All time'} icon={Megaphone} tint="amber" href={can('campaigns') ? '/campaigns' : undefined} />
        <StatCard label="Active bots" value={num(bots)} note={bots ? 'Answering automatically' : 'No automation is on'} icon={Bot} tint="violet" href={can('automations') ? '/automations' : undefined} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ChartCard title="Message activity" hint="Last 14 days" legend={ACTIVITY_SERIES} className="rounded-2xl" head={['Date', 'Sent', 'Received']} rows={[...recent].reverse().map((d) => [date(d.date), d.sent, d.received])}>
          <ActivityChart data={recent} height={250} />
        </ChartCard>
        <RecentChats onImport={onImport} />
      </div>
      <div className={cn('mt-4 grid gap-4', showCampaigns && 'lg:grid-cols-2')}>
        {showCampaigns && <CampaignRates />}
        <Card className="rounded-2xl">
          <CardHeader title="Delivery" hint="Last 30 days" />
          {totals.sent ? <CardBody><DeliveryBreakdown stats={totals} /></CardBody> : <EmptyState icon={CheckCheck} title="Nothing to show yet" />}
        </Card>
      </div>
    </>
  )
}

function RecentChats({ onImport }: { onImport: () => void }) {
  const can = useCan()
  const chats = useConversations({ pageSize: 4 }, can('inbox'))
  const quick = [
    can('campaigns') && { label: 'Broadcast', icon: Megaphone, href: '/campaigns/new' },
    can('contacts') && { label: 'Import', icon: Upload, onClick: onImport },
    can('contacts') && { label: 'Groups', icon: BookUser, href: '/groups' },
    can('templates') && { label: 'Templates', icon: FileText, href: '/templates' },
  ].filter((x) => x !== false)
  const tile = 'flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-1 py-3 text-xs font-medium transition-colors hover:bg-muted [&_svg]:size-4.5 [&_svg]:text-brand-ink'
  return (
    <Card className="flex flex-col rounded-2xl">
      <CardHeader title={can('inbox') ? 'Recent chats' : 'Quick actions'} action={can('inbox') && <Button variant="link" asChild><Link href="/inbox">Open inbox</Link></Button>} />
      {can('inbox') && (
        <div className="flex-1">
          <Loaded query={chats}>{({ results }) => results.length ? (
            <ul className="px-2.5">
              {results.map((c) => (
                <li key={c.id}>
                  <Link href={`/inbox/${c.id}`} className="flex items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-muted">
                    <Avatar name={c.contact.name} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-medium">{c.contact.name}</span><span className="block truncate text-xs text-muted-foreground">{c.preview || 'No messages yet'}</span></span>
                    <span className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">{c.lastMessageAt && chatStamp(c.lastMessageAt)}{c.unread > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] leading-4.5 font-medium text-brand-foreground">{num(c.unread)}<span className="sr-only"> unread</span></span>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={MessageSquare} title="No chats yet" hint="New customer chats will appear here." className="py-8" />}</Loaded>
        </div>
      )}
      {quick.length > 0 && (
        <div className="grid grid-cols-4 gap-2 p-5 pt-3">
          {quick.map(({ label, icon: Icon, href, onClick }) => href
            ? <Link key={label} href={href} className={tile}><Icon />{label}</Link>
            : <button key={label} type="button" onClick={onClick} className={tile}><Icon />{label}</button>)}
        </div>
      )}
    </Card>
  )
}

function CampaignRates() {
  const can = useCan()
  const campaigns = useCampaigns()
  const top = (campaigns.data ?? []).filter((c) => c.status === 'completed').slice(0, 5)
  return (
    <Card className="rounded-2xl">
      <CardHeader title="Campaign performance" hint="Read rate" action={can('campaigns') && <Button variant="link" asChild><Link href="/campaigns">View all</Link></Button>} />
      {top.length ? <CardBody><RateBars rows={top.map((c) => ({ id: c.id, label: c.name, hint: `${num(c.stats.sent)} sent`, value: pct(c.stats.read, c.stats.sent) }))} /></CardBody>
        : <Loaded query={campaigns}>{() => <EmptyState icon={Megaphone} title="No finished campaigns" action={can('campaigns') && <Button asChild variant="outline"><Link href="/campaigns/new">New Campaign</Link></Button>} />}</Loaded>}
    </Card>
  )
}
