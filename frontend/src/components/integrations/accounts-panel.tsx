'use client'
import { Smartphone } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { DetailRow, EmptyState, Loaded, Notice } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useAction } from '@/hooks/use-action'
import { useCan } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { useAccounts } from '@/lib/queries'
import type { WhatsAppAccount } from '@/types'
import { ConnectButton } from './connect-button'

const QUALITY = { high: ['success', 'High'], medium: ['warning', 'Medium'], low: ['danger', 'Low'] } as const

function AccountCard({ account: a }: { account: WhatsAppAccount }) {
  const can = useCan()
  const { pending, run } = useAction()
  const disconnect = async () => {
    if (await confirm({ title: `Disconnect ${a.displayName}?`, description: 'Messages from this number will stop arriving here and nothing can be sent from it. Your contacts and history stay.', confirmLabel: 'Disconnect', destructive: true }))
      await run(() => api.del(`accounts/${a.id}`), { refresh: ['accounts'], success: `${a.displayName} disconnected` })
  }
  return (
    <Card>
      <div className="flex items-center gap-3 border-b px-5 py-4">
        <Smartphone className="size-5 text-subtle" strokeWidth={1.75} />
        <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-medium">{a.businessName}</h2><p className="text-[13px] text-muted-foreground">{a.phone}</p></div>
        {a.isDefault && <Badge>Sending from this</Badge>}
        {a.error ? <Badge tone="danger">Needs attention</Badge> : <StatusBadge status="connected" />}
      </div>
      {a.error && <div className="px-5 pt-4"><Notice tone="danger">{a.error}</Notice></div>}
      <dl className="grid gap-x-10 px-5 py-2 md:grid-cols-2">
        <DetailRow label="Display name">{a.displayName}</DetailRow>
        <DetailRow label="Phone number">{a.phone}</DetailRow>
        <DetailRow label="WABA ID"><span className="tabular-nums">{a.wabaId}</span></DetailRow>
        <DetailRow label="Phone Number ID"><span className="tabular-nums">{a.phoneNumberId}</span></DetailRow>
        <DetailRow label="Quality rating">{a.quality ? <Badge tone={QUALITY[a.quality][0]}>{QUALITY[a.quality][1]}</Badge> : 'Not available'}</DetailRow>
        <DetailRow label="Messaging limit">{a.messagingLimit || 'Not available'}</DetailRow>
      </dl>
      {can('integrations') && (
        <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-3">
          <Button variant="outline" size="sm" className="text-danger-foreground" onClick={() => void disconnect()}>Disconnect</Button>
          <Button variant="outline" size="sm" loading={pending} onClick={() => void run(() => api.post(`accounts/${a.id}/check`), { refresh: ['accounts'], success: 'Checked with Meta' })}>Check now</Button>
          {!a.isDefault && <Button size="sm" onClick={() => void run(() => api.post(`accounts/${a.id}/default`), { refresh: ['accounts'], success: `Now sending from ${a.displayName}` })}>Send from this</Button>}
        </div>
      )}
    </Card>
  )
}

export function AccountsPanel() {
  return (
    <Loaded query={useAccounts()}>{(accounts) => accounts.length
      ? <div className="grid gap-4">{accounts.map((a) => <AccountCard key={a.id} account={a} />)}</div>
      : <Card><EmptyState icon={Smartphone} title="No WhatsApp account connected" hint="Sign in with Meta to link your business number." action={<ConnectButton />} /></Card>}
    </Loaded>
  )
}
