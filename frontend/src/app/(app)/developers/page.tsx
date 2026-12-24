'use client'
import { BookOpen, Copy, KeyRound, Plus, ScrollText, Webhook } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { ApiConfigPanel } from '@/components/integrations/api-config-panel'
import { Badge } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { DataTable, type Column } from '@/components/shared/data-table'
import { Field } from '@/components/shared/field'
import { FilterBar, FilterSelect, SearchInput } from '@/components/shared/filters'
import { DetailRow, EmptyState, Loaded, Notice, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader } from '@/components/ui/card'
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { ago, date, dateTime } from '@/lib/format'
import { useApiKeys, useApiLogs, useWebhookLogs } from '@/lib/queries'
import { copyText } from '@/lib/utils'
import type { ApiKey, ApiLog, WebhookLog } from '@/types'

const EVENTS: Array<[string, string]> = [
  ['messages', 'Incoming messages and delivery status'], ['message_template_status_update', 'Template approvals and rejections'], ['phone_number_quality_update', 'Messaging limit changes'],
]
const when = (iso: string) => <span className="whitespace-nowrap text-muted-foreground" title={dateTime(iso)}>{ago(iso)}</span>
const copy = (text: string) => void copyText(text).then((ok) => (ok ? toast.success('Copied') : toast.error('Could not copy')))
const useOrigin = () => useSyncExternalStore(() => () => {}, () => location.origin, () => '')

const HOOKS: Column<WebhookLog>[] = [
  { key: 'event', header: 'Event', cell: (l) => <code className="text-xs">{l.field}</code> },
  { key: 'detail', header: 'Detail', className: 'hidden sm:table-cell', cell: (l) => l.summary || '–' },
  { key: 'result', header: 'Result', cell: (l) => <Badge tone={l.error ? 'danger' : 'success'}>{l.error ? 'Failed' : 'Received'}</Badge> },
  { key: 'at', header: 'Received', align: 'right', sort: (l) => Date.parse(l.createdAt), cell: (l) => when(l.createdAt) },
]
function WebhookTab() {
  const logs = useWebhookLogs()
  const callback = `${useOrigin()}/api/webhooks/whatsapp`
  const last = logs.data?.[0]
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Webhook" />
          <CardBody>
            <dl className="divide-y">
              <DetailRow label="Callback URL"><span className="inline-flex max-w-full items-center gap-1"><code className="truncate text-xs">{callback}</code><Button variant="ghost" size="icon-sm" aria-label="Copy callback URL" onClick={() => copy(callback)}><Copy /></Button></span></DetailRow>
              <DetailRow label="Verification">{last ? <Badge tone="success">Receiving events</Badge> : <Badge>No events yet</Badge>}</DetailRow>
              <DetailRow label="Last webhook received">{last ? ago(last.createdAt) : 'None'}</DetailRow>
            </dl>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Subscribe to these events" hint="In your Meta app, under WhatsApp webhooks" />
          <CardBody><ul className="grid gap-3">{EVENTS.map(([id, label]) => <li key={id} className="text-[13px]">{label}<code className="block text-xs text-muted-foreground">{id}</code></li>)}</ul></CardBody>
        </Card>
      </div>
      <Card><CardHeader title="Webhook logs" /><Loaded query={logs}>{(rows) => <DataTable label="Webhook logs" rows={rows} columns={HOOKS} empty={<EmptyState icon={Webhook} title="No webhooks received" />} />}</Loaded></Card>
    </div>
  )
}

const LOGS: Column<ApiLog>[] = [
  { key: 'method', header: 'Type', cell: (l) => <code className="text-xs font-medium">{l.method}</code> },
  { key: 'endpoint', header: 'Endpoint', cell: (l) => <code className="text-xs">{l.endpoint}</code> },
  { key: 'status', header: 'Status', sort: (l) => l.status ?? 0, cell: (l) => <Badge tone={l.error ? 'danger' : 'success'}>{l.status ?? 'No reply'}</Badge> },
  { key: 'error', header: 'Error', className: 'hidden md:table-cell', cell: (l) => <span className="text-muted-foreground">{l.error || '–'}</span> },
  { key: 'at', header: 'Time', align: 'right', sort: (l) => Date.parse(l.createdAt), cell: (l) => when(l.createdAt) },
]
function LogsTab() {
  const logs = useApiLogs()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState('all')
  const rows = (logs.data ?? []).filter((l) => l.endpoint.includes(query.trim()) && (result === 'all' || (result === 'ok') === !l.error))
  return (
    <Card>
      <CardHeader title="API logs" hint="Requests to Meta" className="pb-0" />
      <FilterBar><SearchInput value={query} onChange={setQuery} placeholder="Search endpoints" /><FilterSelect label="Result" all="All results" value={result} onChange={setResult} options={[{ value: 'ok', label: 'Successful' }, { value: 'error', label: 'Errors' }]} /></FilterBar>
      <div className="border-t"><Loaded query={logs}>{(all) => <DataTable label="API logs" rows={rows} columns={LOGS} empty={<EmptyState icon={ScrollText} title={all.length ? 'No matching requests' : 'No requests yet'} />} />}</Loaded></div>
    </Card>
  )
}

function KeysTab() {
  const keys = useApiKeys()
  const { pending, run } = useAction()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [made, setMade] = useState('')
  const create = () => run(() => api.post<ApiKey>('api-keys', { name: name.trim() }), { refresh: ['api-keys'], done: (k) => setMade(k.key!) })
  const revoke = async (k: ApiKey) => {
    if (await confirm({ title: `Revoke ${k.name}?`, description: 'Software that uses this key will stop working at once.', confirmLabel: 'Revoke', destructive: true })) await run(() => api.del(`api-keys/${k.id}`), { refresh: ['api-keys'], success: 'Key revoked' })
  }
  const columns: Column<ApiKey>[] = [
    { key: 'name', header: 'Name', sort: (k) => k.name, cell: (k) => <span className="font-medium">{k.name}</span> },
    { key: 'key', header: 'Key', className: 'hidden sm:table-cell', cell: (k) => <code className="text-xs">{k.prefix}••••••••</code> },
    { key: 'created', header: 'Created', className: 'hidden md:table-cell', sort: (k) => Date.parse(k.createdAt), cell: (k) => date(k.createdAt) },
    { key: 'used', header: 'Last used', cell: (k) => (k.lastUsedAt ? when(k.lastUsedAt) : <span className="text-muted-foreground">Never</span>) },
    { key: 'actions', header: '', align: 'right', cell: (k) => <Button variant="outline" size="sm" className="text-danger-foreground" onClick={() => void revoke(k)}>Revoke</Button> },
  ]
  const show = () => { setName(''); setMade(''); setOpen(true) }
  return (
    <Card>
      <CardHeader title="API keys" hint="Let ERPNext, POS or other software send messages" action={<span className="flex gap-2"><Button variant="outline" size="sm" asChild><a href="/api/docs" target="_blank" rel="noreferrer"><BookOpen />API docs</a></Button><Button size="sm" onClick={show}><Plus />Create key</Button></span>} />
      <Loaded query={keys}>{(rows) => <DataTable label="API keys" rows={rows} columns={columns} empty={<EmptyState icon={KeyRound} title="No API keys" action={<Button onClick={show}>Create key</Button>} />} />}</Loaded>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {made ? <>
            <DialogHeader title="Copy your key now" />
            <DialogBody className="grid gap-3"><Notice tone="warning">You will not see this key again.</Notice><div className="flex gap-2"><Input readOnly aria-label="API key" value={made} className="font-mono text-xs" onFocus={(e) => e.target.select()} /><Button variant="outline" size="icon" aria-label="Copy key" onClick={() => copy(made)}><Copy /></Button></div></DialogBody>
            <DialogFooter><Button onClick={() => setOpen(false)}>Done</Button></DialogFooter>
          </> : (
            <form onSubmit={(e) => { e.preventDefault(); void create() }}>
              <DialogHeader title="Create API key" />
              <DialogBody><Field label="Name" hint="For example, ERPNext"><Input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field></DialogBody>
              <DialogFooter><Button type="submit" loading={pending} disabled={!name.trim()}>Create key</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}

export default function Developers() {
  return (
    <>
      <PageHeader title="API & Webhooks" />
      <Tabs defaultValue="api">
        <TabsList className="mb-4"><TabsTrigger value="api">API</TabsTrigger><TabsTrigger value="webhooks">Webhooks</TabsTrigger><TabsTrigger value="keys">API keys</TabsTrigger><TabsTrigger value="logs">Logs</TabsTrigger></TabsList>
        <TabsContent value="api"><ApiConfigPanel /></TabsContent>
        <TabsContent value="webhooks"><WebhookTab /></TabsContent>
        <TabsContent value="keys"><KeysTab /></TabsContent>
        <TabsContent value="logs"><LogsTab /></TabsContent>
      </Tabs>
    </>
  )
}
