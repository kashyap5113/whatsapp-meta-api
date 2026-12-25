'use client'
import { BookUser, Ellipsis, Megaphone, Pencil, Plus, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { GroupDialog } from '@/components/contacts/group-dialog'
import { confirm } from '@/components/shared/confirm'
import { DataTable, type Column } from '@/components/shared/data-table'
import { FilterBar, SearchInput } from '@/components/shared/filters'
import { EmptyState, Loaded, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useAction } from '@/hooks/use-action'
import { useCan } from '@/hooks/use-me'
import { api } from '@/lib/api'
import { date, num } from '@/lib/format'
import { useGroups } from '@/lib/queries'
import type { Group } from '@/types'

export default function Groups() {
  const router = useRouter()
  const can = useCan()
  const list = useGroups()
  const groups = useMemo(() => list.data ?? [], [list.data])
  const { run } = useAction()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const rows = useMemo(() => groups.filter((g) => g.name.toLowerCase().includes(q.trim().toLowerCase())), [groups, q])

  const remove = async (g: Group) => {
    if (await confirm({ title: `Delete ${g.name}?`, description: 'The contacts in it are kept.', confirmLabel: 'Delete', destructive: true }))
      await run(() => api.del(`groups/${g.id}`), { refresh: ['groups', 'contacts'], success: `${g.name} deleted` })
  }
  const send = (g: Group) => router.push(`/campaigns/new?group=${g.id}`)

  const columns: Column<Group>[] = [
    { key: 'name', header: 'Group', sort: (g) => g.name, cell: (g) => <div><p className="font-medium">{g.name}</p>{g.description && <p className="text-xs text-muted-foreground">{g.description}</p>}</div> },
    { key: 'members', header: 'Members', align: 'right', sort: (g) => g.contactCount, cell: (g) => num(g.contactCount) },
    { key: 'reachable', header: 'Can receive campaigns', align: 'right', className: 'hidden sm:table-cell', sort: (g) => g.reachableCount, cell: (g) => num(g.reachableCount) },
    { key: 'created', header: 'Created', className: 'hidden md:table-cell', sort: (g) => Date.parse(g.createdAt), cell: (g) => <span className="whitespace-nowrap text-muted-foreground">{date(g.createdAt)}</span> },
    { key: 'actions', header: '', align: 'right', cell: (g) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${g.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          {can('campaigns') && <DropdownMenuItem onSelect={() => send(g)}><Megaphone />Send campaign</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => setEditing(g.id)}><Pencil />Edit members</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => void remove(g)}><Trash2 />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) },
  ]

  return (
    <>
      <PageHeader title="Groups"><Button variant="brand" onClick={() => setEditing('new')}><Plus />New group</Button></PageHeader>
      <Card>
        <FilterBar><SearchInput value={q} onChange={setQ} placeholder="Search groups" /></FilterBar>
        <div className="border-t">
          <Loaded query={list}>{() => <DataTable label="Groups" rows={rows} columns={columns} onRowClick={(g) => setEditing(g.id)}
            empty={groups.length
              ? <EmptyState icon={BookUser} title="No matching groups" action={<Button variant="outline" onClick={() => setQ('')}>Clear search</Button>} />
              : <EmptyState icon={BookUser} title="No groups yet" hint="Put contacts in a group, then send a campaign to all of them at once." action={<Button onClick={() => setEditing('new')}>New group</Button>} />} />}</Loaded>
        </div>
      </Card>
      <GroupDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} id={editing && editing !== 'new' ? editing : undefined} />
    </>
  )
}
