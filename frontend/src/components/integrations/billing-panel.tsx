'use client'
import { toast } from 'sonner'
import { StatusBadge } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { DetailRow, Loaded, Notice } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { useAction } from '@/hooks/use-action'
import { useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { date, money, num } from '@/lib/format'
import { useBilling, useOverview, useTeam } from '@/lib/queries'
import { loadScript } from '@/lib/signup'
import type { Billing, Plan } from '@/types'

const LIVE = ['authenticated', 'active', 'pending', 'halted']

function Subscription({ billing: { configured, plans, subscription: s } }: { billing: Billing }) {
  const { user, workspace } = useMe()
  const { pending, run } = useAction()
  const live = !!s && LIVE.includes(s.status)

  const subscribe = (p: Plan) => run(async () => {
    if (!window.Razorpay) await loadScript('https://checkout.razorpay.com/v1/checkout.js')
    return api.post<{ subscriptionId: string; keyId: string }>('billing', { planId: p.id })
  }, {
    done: ({ subscriptionId, keyId }) => new window.Razorpay!({
      key: keyId, subscription_id: subscriptionId, name: 'SkyERP', description: p.name, prefill: { name: user.name, email: user.email }, notes: { workspace: workspace.name },
      // The server checks Razorpay's signature. This callback alone proves nothing.
      handler: (res: unknown) => void run(() => api.post('billing/verify', res), { refresh: ['billing'], done: () => toast.success(`You are on ${p.name}`) }),
    }).open(),
  })
  const cancel = async () => {
    if (await confirm({ title: 'Cancel your subscription?', description: s?.currentEnd ? `You keep access until ${date(s.currentEnd)}.` : 'It ends after the period you have paid for.', confirmLabel: 'Cancel subscription', cancelLabel: 'Keep it', destructive: true }))
      await run(() => api.del('billing'), { refresh: ['billing'], success: 'Subscription cancelled' })
  }
  if (!configured) return <Notice>Payments are not set up. Add your Razorpay keys and plan IDs on the server.</Notice>
  return (
    <div className="grid gap-4">
      {live && (
        <div>
          <dl className="divide-y"><DetailRow label="Plan">{s.planName}</DetailRow><DetailRow label="Status"><StatusBadge status={s.status} /></DetailRow>{s.currentEnd && <DetailRow label={s.cancelAtEnd ? 'Ends' : 'Renews'}>{date(s.currentEnd)}</DetailRow>}</dl>
          {!s.cancelAtEnd && <Button variant="outline" className="mt-3 text-danger-foreground" onClick={() => void cancel()}>Cancel subscription</Button>}
        </div>
      )}
      {(!live || s.cancelAtEnd) && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className="flex flex-col rounded-lg border p-4">
              <p className="text-[13px] font-medium">{p.name}</p>
              <p className="mt-1 text-xl font-medium">{money(p.amount, p.currency)}<span className="text-[13px] font-normal text-muted-foreground"> {p.interval > 1 ? `every ${p.interval} periods` : p.period}</span></p>
              {p.description && <p className="mt-1 text-[13px] text-muted-foreground">{p.description}</p>}
              <Button className="mt-4" loading={pending} onClick={() => void subscribe(p)}>Choose {p.name}</Button>
            </div>
          ))}
        </div>
      )}
      <p className="text-[13px] text-muted-foreground">Meta charges for WhatsApp messages separately.</p>
    </div>
  )
}

export function BillingPanel() {
  const usage = useOverview()
  const team = useTeam()
  return (
    <div className="grid gap-4">
      <Card><CardHeader title="Subscription" /><CardBody><Loaded query={useBilling()}>{(b) => <Subscription billing={b} />}</Loaded></CardBody></Card>
      <Card><CardHeader title="Usage" hint="Last 30 days" /><CardBody><Loaded query={usage}>{(u) => <dl className="divide-y"><DetailRow label="Messages sent">{num(u.totals.sent)}</DetailRow><DetailRow label="Contacts">{num(u.contacts.now)}</DetailRow><DetailRow label="Team members">{num(team.data?.length ?? 0)}</DetailRow></dl>}</Loaded></CardBody></Card>
    </div>
  )
}
