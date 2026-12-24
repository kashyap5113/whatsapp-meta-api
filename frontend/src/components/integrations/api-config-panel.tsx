'use client'
import { RefreshCw } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/shared/badges'
import { DetailRow } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { useAction } from '@/hooks/use-action'
import { useCan, useConnection, useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'

const mask = (id: string) => `${'•'.repeat(Math.max(0, id.length - 4))}${id.slice(-4)}`

export function ApiConfigPanel() {
  const { status, current, error } = useConnection()
  const { meta } = useMe()
  const can = useCan()
  const { pending, run } = useAction()
  return (
    <Card>
      <CardHeader title="API configuration" action={current && can('integrations') && <Button variant="outline" size="sm" loading={pending} onClick={() => void run(() => api.post(`accounts/${current.id}/check`), { refresh: ['accounts', 'api-logs'], success: 'Connection works' })}>{!pending && <RefreshCw />}Check connection</Button>} />
      <CardBody>
        <dl className="divide-y">
          <DetailRow label="Connected account">{current?.displayName ?? 'None'}</DetailRow>
          <DetailRow label="API connection">{status === 'connected' ? <StatusBadge status="connected" /> : <Badge tone={status === 'error' ? 'danger' : 'neutral'}>{{ error: 'Error', checking: 'Checking', disconnected: 'Not connected' }[status]}</Badge>}</DetailRow>
          <DetailRow label="Access token">{!current ? 'No token' : error ? 'Rejected by Meta' : 'Encrypted on the server'}</DetailRow>
          <DetailRow label="Phone Number ID">{current ? <span className="tabular-nums">{mask(current.phoneNumberId)}</span> : '–'}</DetailRow>
          <DetailRow label="WABA ID">{current ? <span className="tabular-nums">{mask(current.wabaId)}</span> : '–'}</DetailRow>
          <DetailRow label="Graph API version">{meta.graphVersion || 'Not set'}</DetailRow>
        </dl>
      </CardBody>
    </Card>
  )
}
