'use client'
import { zodResolver } from '@hookform/resolvers/zod'
import { Ellipsis, Mail, Pencil, Plus, Trash2, UserCheck, UserX, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { StatusBadge } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { DataTable, type Column } from '@/components/shared/data-table'
import { Field } from '@/components/shared/field'
import { FilterBar, FilterSelect, SearchInput, SimpleSelect } from '@/components/shared/filters'
import { EmptyState, Loaded, PageHeader } from '@/components/shared/page'
import { PermissionsMatrix, ROLES } from '@/components/team/permissions-matrix'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { Avatar } from '@/components/ui/controls'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { showErrors, useAction } from '@/hooks/use-action'
import { useCan, useMe } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { ago } from '@/lib/format'
import { useTeam } from '@/lib/queries'
import type { TeamMember } from '@/types'

const schema = z.object({
  name: z.string().trim().min(1, 'Enter a name'), email: z.email('Enter a valid email'),
  role: z.enum(['Super Admin', 'Admin', 'Campaign Manager', 'Support Agent', 'Viewer']), team: z.string(),
})

function MemberForm({ member, onDone }: { member: TeamMember | null; onDone: () => void }) {
  const me = useMe().user
  const { pending, run } = useAction()
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { name: member?.name ?? '', email: member?.email ?? '', role: member?.role ?? 'Support Agent', team: member?.team ?? '' } })
  const { register, control, formState: { errors } } = form
  const submit = form.handleSubmit((v) => run(() => (member ? api.patch(`team/${member.id}`, v) : api.post('team', v)), {
    refresh: ['team', 'session'], success: member ? 'Team member updated' : `Invite sent to ${v.email}`, done: onDone, failed: (e) => showErrors(form, e),
  }))
  return (
    <form onSubmit={submit} noValidate>
      <DialogHeader title={member ? 'Edit team member' : 'Invite team member'} />
      <DialogBody className="grid gap-4">
        <Field label="Name" error={errors.name?.message}><Input autoFocus {...register('name')} /></Field>
        <Field label="Email" error={errors.email?.message}><Input type="email" {...register('email')} /></Field>
        {member?.id !== me.id && <Controller control={control} name="role" render={({ field }) => <Field label="Role"><SimpleSelect value={field.value} onChange={field.onChange} options={ROLES.filter((r) => r !== 'Super Admin' || me.role === 'Super Admin')} /></Field>} />}
        <Field label="Team" optional><Input placeholder="Support" {...register('team')} /></Field>
      </DialogBody>
      <DialogFooter><DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose><Button type="submit" loading={pending}>{member ? 'Save changes' : 'Invite'}</Button></DialogFooter>
    </form>
  )
}

export default function Team() {
  const query_ = useTeam()
  const me = useMe().user
  const canEdit = useCan()('team')
  const { run } = useAction()
  const refresh = ['team', 'conversations']
  const [query, setQuery] = useState('')
  const [role, setRole] = useState('all')
  const [status, setStatus] = useState('all')
  const [editing, setEditing] = useState<TeamMember | 'new' | null>(null)
  const rows = (query_.data ?? []).filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(query.trim().toLowerCase()) && (role === 'all' || m.role === role) && (status === 'all' || m.status === status))

  // Only a Super Admin may change another Super Admin.
  const manages = (m: TeamMember) => canEdit && (m.role !== 'Super Admin' || me.role === 'Super Admin')
  const setActive = async (m: TeamMember, on: boolean) => {
    if (!on && !(await confirm({ title: `Deactivate ${m.name}?`, description: 'They lose access and their conversations become unassigned.', confirmLabel: 'Deactivate', destructive: true }))) return
    await run(() => api.post(`team/${m.id}/${on ? 'activate' : 'deactivate'}`), { refresh, success: on ? `${m.name} is active` : `${m.name} deactivated` })
  }
  const del = async (m: TeamMember) => {
    if (!(await confirm({ title: `Remove ${m.name}?`, description: 'Their conversations become unassigned.', confirmLabel: 'Remove', destructive: true }))) return
    await run(() => api.del(`team/${m.id}`), { refresh, success: `${m.name} removed` })
  }
  const columns: Column<TeamMember>[] = [
    { key: 'name', header: 'Name', sort: (m) => m.name, cell: (m) => <div className="flex items-center gap-3"><Avatar name={m.name} /><div className="min-w-0"><p className="font-medium whitespace-nowrap">{m.name}{m.id === me.id && <span className="font-normal text-muted-foreground"> (you)</span>}</p><p className="truncate text-xs text-muted-foreground">{m.email}</p></div></div> },
    { key: 'role', header: 'Role', sort: (m) => m.role, cell: (m) => <span className="whitespace-nowrap">{m.role}</span> },
    { key: 'team', header: 'Team', className: 'hidden lg:table-cell', sort: (m) => m.team, cell: (m) => <span className="text-muted-foreground">{m.team || '–'}</span> },
    { key: 'status', header: 'Status', className: 'hidden sm:table-cell', sort: (m) => m.status, cell: (m) => <StatusBadge status={m.status} /> },
    { key: 'login', header: 'Last login', className: 'hidden md:table-cell', sort: (m) => (m.lastLogin ? Date.parse(m.lastLogin) : 0), cell: (m) => <span className="whitespace-nowrap text-muted-foreground">{m.lastLogin ? ago(m.lastLogin) : 'Never'}</span> },
    { key: 'actions', header: '', align: 'right', cell: (m) => manages(m) && (
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${m.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditing(m)}><Pencil />Edit</DropdownMenuItem>
          {m.id !== me.id && <>
            {m.status === 'invited' && <DropdownMenuItem onSelect={() => void run(() => api.post(`team/${m.id}/invite`), { success: `Invite sent to ${m.email}` })}><Mail />Resend invite</DropdownMenuItem>}
            {m.status === 'active' && <DropdownMenuItem onSelect={() => void setActive(m, false)}><UserX />Deactivate</DropdownMenuItem>}
            {m.status === 'inactive' && <DropdownMenuItem onSelect={() => void setActive(m, true)}><UserCheck />Activate</DropdownMenuItem>}
            <DropdownMenuSeparator /><DropdownMenuItem destructive onSelect={() => void del(m)}><Trash2 />Remove</DropdownMenuItem>
          </>}
        </DropdownMenuContent>
      </DropdownMenu>
    ) },
  ]
  return (
    <>
      <PageHeader title="Team members">{canEdit && <Button variant="brand" onClick={() => setEditing('new')}><Plus />Invite</Button>}</PageHeader>
      <Tabs defaultValue="members">
        <TabsList className="mb-4"><TabsTrigger value="members">Members</TabsTrigger><TabsTrigger value="permissions">Permissions</TabsTrigger></TabsList>
        <TabsContent value="members">
          <Card>
            <FilterBar>
              <SearchInput value={query} onChange={setQuery} placeholder="Search team" />
              <FilterSelect label="Role" all="All roles" value={role} onChange={setRole} options={ROLES} />
              <FilterSelect label="Status" all="Any status" value={status} onChange={setStatus} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'invited', label: 'Invited' }]} />
            </FilterBar>
            <div className="border-t"><Loaded query={query_}>{() => <DataTable label="Team members" rows={rows} columns={columns} empty={<EmptyState icon={UsersRound} title="No matching people" action={<Button variant="outline" onClick={() => { setQuery(''); setRole('all'); setStatus('all') }}>Clear filters</Button>} />} />}</Loaded></div>
          </Card>
        </TabsContent>
        <TabsContent value="permissions"><Card><CardHeader title="Role permissions" hint="Super Admin always has full access" /><PermissionsMatrix /></Card></TabsContent>
      </Tabs>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}><DialogContent>{editing && <MemberForm member={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}</DialogContent></Dialog>
    </>
  )
}
