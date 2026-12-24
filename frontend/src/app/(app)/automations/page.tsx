'use client'
import { ArrowRight, Copy, Ellipsis, Pencil, Plus, Trash2, Workflow } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Fragment, useState } from 'react'
import { describe, steps } from '@/components/automations/flow'
import { StatusBadge } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { EmptyState, Loaded, Notice, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Switch } from '@/components/ui/controls'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAction } from '@/hooks/use-action'
import { useConnection, useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { num } from '@/lib/format'
import { useAutomations, useTeam } from '@/lib/queries'
import type { Automation } from '@/types'

const Arrow = () => <ArrowRight className="mx-auto size-4 shrink-0 rotate-90 text-subtle md:rotate-0" />

export default function Automations() {
  const router = useRouter()
  const query = useAutomations()
  const all = query.data ?? []
  const names = { team: useTeam().data ?? [], hours: useMe().workspace.settings.messages }
  const { status } = useConnection()
  const { pending, run } = useAction()
  const [view, setView] = useState('all')
  const active = all.filter((a) => a.active).length
  const refresh = ['automations']

  const del = async (a: Automation) => {
    if (await confirm({ title: `Delete ${a.name}?`, description: 'Customers will stop getting this response.', confirmLabel: 'Delete', destructive: true })) await run(() => api.del(`automations/${a.id}`), { refresh, success: 'Rule deleted' })
  }
  const card = (a: Automation) => {
    const list = steps(a), extra = list.length - 4
    const Icon = describe(list[0]!, names).icon
    return (
      <Card key={a.id} className="p-4 sm:px-5">
        <div className="flex items-center gap-3">
          <Icon className="size-4 shrink-0 text-subtle" />
          <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-medium"><Link href={`/automations/${a.id}`} className="hover:underline">{a.name}</Link></h2><p className="text-xs text-muted-foreground">{a.runs ? `Used ${num(a.runs)} times` : 'Not used yet'}</p></div>
          <StatusBadge status={a.active ? 'active' : 'inactive'} />
          <Switch checked={a.active} disabled={pending} aria-label={`${a.name} active`} onCheckedChange={(on) => void run(() => api.patch(`automations/${a.id}`, { active: on }), { refresh, success: `${a.name} is ${on ? 'on' : 'off'}` })} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${a.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onSelect={() => router.push(`/automations/${a.id}`)}><Pencil />Edit</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void run(() => api.post('automations', { name: `${a.name.slice(0, 110)} copy`, nodes: a.nodes, edges: a.edges, active: false }), { refresh, success: 'Rule duplicated' })}><Copy />Duplicate</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onSelect={() => void del(a)}><Trash2 />Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="mt-3.5 flex flex-col items-stretch gap-1.5 md:flex-row md:items-center">
          {list.slice(0, 4).map((n, i) => {
            const d = describe(n, names)
            return (
              <Fragment key={n.id}>
                {i > 0 && <Arrow />}
                <div className="min-w-0 flex-1 rounded-lg bg-muted/70 px-3.5 py-2.5"><p className="text-xs text-muted-foreground">{n.branch && `If ${n.branch}: `}{n.type === 'trigger' ? 'Trigger' : d.title}</p><p className="mt-0.5 line-clamp-2 text-[13px]" title={d.text}>{d.text || 'Someone who left the team'}</p></div>
              </Fragment>
            )
          })}
          {extra > 0 && <p className="shrink-0 px-1 text-[13px] text-muted-foreground">and {extra} more</p>}
        </div>
      </Card>
    )
  }
  return (
    <>
      <PageHeader title="Automations" subtitle={query.data && `${active} of ${all.length} active`}><Button variant="brand" asChild><Link href="/automations/new"><Plus />Create rule</Link></Button></PageHeader>
      {status === 'disconnected' && active > 0 && <div className="mb-4"><Notice action={<Button variant="link" className="text-current" asChild><Link href="/accounts">Connect</Link></Button>}>Active rules start replying once a WhatsApp account is connected.</Notice></div>}
      {all.length > 0 && <Tabs value={view} onValueChange={setView} className="mb-4"><TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="active">Active</TabsTrigger><TabsTrigger value="inactive">Inactive</TabsTrigger></TabsList></Tabs>}
      <Loaded query={query}>{() => {
        const list = all.filter((a) => view === 'all' || a.active === (view === 'active'))
        return list.length ? <div className="grid gap-3">{list.map(card)}</div>
          : <Card><EmptyState icon={Workflow} title={all.length ? `No ${view} rules` : 'No rules yet'} hint={all.length ? undefined : 'Reply to common messages automatically.'} action={!all.length && <Button asChild><Link href="/automations/new">Create rule</Link></Button>} /></Card>
      }}</Loaded>
    </>
  )
}
