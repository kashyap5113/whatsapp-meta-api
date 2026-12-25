'use client'
import { Ban, BookUser, Download, Ellipsis, MessageSquare, Pencil, Plus, Tag as TagIcon, Trash2, Upload, Users, X } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { ContactDialog, parseTags } from '@/components/contacts/contact-dialog'
import { NameGroupDialog } from '@/components/contacts/group-dialog'
import { ImportDialog } from '@/components/contacts/import-dialog'
import { OPT_IN_LABEL, OptInBadge, StatusBadge, Tag } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { DataTable, type Column } from '@/components/shared/data-table'
import { FilterBar, FilterSelect, SearchInput } from '@/components/shared/filters'
import { EmptyState, Loaded, PageHeader } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Avatar } from '@/components/ui/controls'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAction } from '@/hooks/use-action'
import { useCan, useDebounced } from '@/hooks/use-me'
import { api, query as toQuery } from '@/lib/api'
import { downloadUrl } from '@/lib/csv'
import { ago, num } from '@/lib/format'
import { useContacts, useContactSummary, useGroups } from '@/lib/queries'
import { cn } from '@/lib/utils'
import type { Contact, Conversation, OptIn } from '@/types'

const SIZE = 12
const NONE = { tag: 'all', group: 'all', optIn: 'all', status: 'all' }

export default function Contacts() {
  const router = useRouter()
  const can = useCan()
  const linked = useSearchParams().get('q')
  const [q, setQ] = useState(linked ?? '')
  const [seen, setSeen] = useState(linked)
  const [filters, setFilters] = useState(NONE)
  const [sort, setSort] = useState({ key: 'last', desc: true })
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState(new Set<string>())
  const [everyone, setEveryone] = useState(false)
  const [editing, setEditing] = useState<Contact | null | 'new'>(null)
  const [importing, setImporting] = useState(false)
  const [newTag, setNewTag] = useState('')
  const [tagging, setTagging] = useState(false)
  const [grouping, setGrouping] = useState(false)
  const { pending, run } = useAction()
  // Search results link here with ?q=, also while this page is already open.
  if (linked !== seen) { setSeen(linked); if (linked) { setQ(linked); setPage(0) } }

  const slow = useDebounced(q.trim())
  const where = { q: slow, ...filters }
  const list = useContacts({ ...where, sort: `${sort.desc ? '-' : ''}${sort.key}`, page: page + 1, pageSize: SIZE })
  const summary = useContactSummary().data
  const count = list.data?.count ?? 0
  const tags = summary?.tags ?? []
  const groups = useGroups().data ?? []
  const picked = everyone ? count : selected.size

  const clear = () => { setSelected(new Set()); setEveryone(false) }
  const filter = (patch: Partial<typeof NONE>) => { setFilters({ ...filters, ...patch }); setPage(0); clear() }
  const target = everyone ? { all: true } : { ids: [...selected] }
  const bulk = (body: object, success: string) => run(() => api.post(`contacts/bulk${everyone ? toQuery(where) : ''}`, { ...body, ...target }), { refresh: ['contacts', 'conversations', 'groups'], success, done: clear })

  const remove = async (one?: Contact) => {
    const label = one ? one.name : `${num(picked)} contact${picked === 1 ? '' : 's'}`
    if (!(await confirm({ title: `Delete ${label}?`, description: 'Their conversations are deleted too. This cannot be undone.', confirmLabel: 'Delete', destructive: true }))) return
    if (one) await run(() => api.del(`contacts/${one.id}`), { refresh: ['contacts', 'conversations'], success: `${label} deleted` })
    else await bulk({ action: 'delete' }, `${label} deleted`)
  }
  const openChat = (c: Contact) => run(() => api.post<Conversation>('conversations', { contactId: c.id }), { done: (v) => router.push(`/inbox/${v.id}`) })
  const block = (c: Contact) => run(() => api.patch(`contacts/${c.id}`, { status: c.status === 'blocked' ? 'active' : 'blocked' }), { refresh: ['contacts', 'conversations'], success: c.status === 'blocked' ? `${c.name} unblocked` : `${c.name} blocked` })
  const file = (type: string) => downloadUrl(`/api/v1/contacts/export${toQuery({ type, ...where, ...(picked && !everyone ? { ids: [...selected].join(',') } : {}) })}`)

  const exportMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" disabled={!count}><Download />Export</Button></DropdownMenuTrigger>
      <DropdownMenuContent><DropdownMenuItem onSelect={() => file('csv')}>CSV file</DropdownMenuItem><DropdownMenuItem onSelect={() => file('xlsx')}>Excel file</DropdownMenuItem></DropdownMenuContent>
    </DropdownMenu>
  )
  const columns: Column<Contact>[] = [
    { key: 'name', header: 'Name', sort: true, cell: (c) => (
      <div className="flex items-center gap-3"><Avatar name={c.name} /><div><p className="font-medium whitespace-nowrap">{c.name}</p><p className="text-xs text-muted-foreground tabular-nums sm:hidden">{c.phone}</p></div>{c.status === 'blocked' && <StatusBadge status="blocked" />}</div>
    ) },
    { key: 'phone', header: 'Phone Number', className: 'hidden sm:table-cell', cell: (c) => <span className="whitespace-nowrap tabular-nums">{c.phone}</span> },
    { key: 'tags', header: 'Tags', className: 'hidden lg:table-cell', cell: (c) => <div className="flex gap-1">{c.tags.slice(0, 2).map((t) => <Tag key={t}>{t}</Tag>)}{c.tags.length > 2 && <Tag>+{c.tags.length - 2}</Tag>}</div> },
    { key: 'optIn', header: 'Opt-in Status', sort: true, cell: (c) => <OptInBadge value={c.optIn} /> },
    { key: 'last', header: 'Last Message', className: 'hidden md:table-cell', sort: true, cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.lastMessageAt ? ago(c.lastMessageAt) : 'Never'}</span> },
    { key: 'actions', header: '', align: 'right', cell: (c) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          {can('inbox') && <DropdownMenuItem onSelect={() => void openChat(c)}><MessageSquare />Open chat</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => setEditing(c)}><Pencil />Edit</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void block(c)}><Ban />{c.status === 'blocked' ? 'Unblock' : 'Block'}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => void remove(c)}><Trash2 />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) },
  ]

  return (
    <>
      <PageHeader title="Contacts" subtitle={summary ? `${num(summary.total)} total, ${num(summary.optedIn)} opted in` : undefined}>
        {!picked && exportMenu}
        <Button variant="outline" onClick={() => setImporting(true)}><Upload />Import</Button>
        <Button variant="brand" onClick={() => setEditing('new')}><Plus />Add contact</Button>
      </PageHeader>
      <Card>
        {picked ? (
          <FilterBar>
            <Button variant="ghost" size="icon" aria-label="Clear selection" onClick={clear}><X /></Button>
            <span className="mr-2 text-[13px] font-medium">{num(picked)} selected</span>
            {!everyone && picked < count && <Button variant="link" className="mr-2" onClick={() => setEveryone(true)}>Select all {num(count)}</Button>}
            <Popover open={tagging} onOpenChange={setTagging}>
              <PopoverTrigger asChild><Button variant="outline"><TagIcon />Add tag</Button></PopoverTrigger>
              <PopoverContent align="start" className="w-64 p-3">
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setTagging(false); void bulk({ action: 'tag', tags: parseTags(newTag) }, `Tagged ${num(picked)} contact${picked === 1 ? '' : 's'}`); setNewTag('') }}>
                  <Input autoFocus aria-label="Tag" placeholder="Tag" list="tag-list" value={newTag} onChange={(e) => setNewTag(e.target.value)} />
                  <datalist id="tag-list">{tags.map((t) => <option key={t} value={t} />)}</datalist>
                  <Button type="submit" disabled={!parseTags(newTag).length}>Add</Button>
                </form>
              </PopoverContent>
            </Popover>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline"><BookUser />Add to group</Button></DropdownMenuTrigger>
              <DropdownMenuContent className="max-h-72 overflow-y-auto">
                {groups.map((g) => <DropdownMenuItem key={g.id} onSelect={() => void bulk({ action: 'group', group: g.id }, `Added to ${g.name}`)}>{g.name}</DropdownMenuItem>)}
                {groups.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => setGrouping(true)}><Plus />New group</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {exportMenu}
            <Button variant="outline" className="text-danger-foreground" disabled={pending} onClick={() => void remove()}><Trash2 />Delete</Button>
          </FilterBar>
        ) : (
          <FilterBar>
            <SearchInput value={q} onChange={(v) => { setQ(v); setPage(0) }} placeholder="Search contacts" />
            <FilterSelect label="Tag" all="All tags" value={filters.tag} onChange={(tag) => filter({ tag })} options={tags} />
            {groups.length > 0 && <FilterSelect label="Group" all="All groups" value={filters.group} onChange={(group) => filter({ group })} options={groups.map((g) => ({ value: g.id, label: g.name }))} />}
            <FilterSelect label="Opt-in status" all="Any consent" value={filters.optIn} onChange={(optIn) => filter({ optIn })} options={(Object.keys(OPT_IN_LABEL) as OptIn[]).map((value) => ({ value, label: OPT_IN_LABEL[value] }))} />
            <FilterSelect label="Contact status" all="Any status" value={filters.status} onChange={(status) => filter({ status })} options={[{ value: 'active', label: 'Active' }, { value: 'blocked', label: 'Blocked' }]} />
          </FilterBar>
        )}
        <div className={cn('border-t transition-opacity', list.isPlaceholderData && 'opacity-60')}>
          <Loaded query={list}>{({ results }) => (
            <DataTable
              label="Contacts" rows={results} columns={columns} pageSize={SIZE} onRowClick={setEditing}
              selected={everyone ? new Set(results.map((r) => r.id)) : selected} onSelectedChange={(ids) => { setEveryone(false); setSelected(ids) }}
              server={{ count, page, onPage: setPage, sort, onSort: (s) => { setSort(s); setPage(0) } }}
              empty={summary?.total
                ? <EmptyState icon={Users} title="No matching contacts" action={<Button variant="outline" onClick={() => { setQ(''); filter(NONE) }}>Clear filters</Button>} />
                : <EmptyState icon={Users} title="No contacts yet" hint="Import a file to get started." action={<Button onClick={() => setImporting(true)}>Import contacts</Button>} />}
            />
          )}</Loaded>
        </div>
      </Card>
      <ContactDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} contact={editing === 'new' ? null : editing} />
      <NameGroupDialog open={grouping} onOpenChange={setGrouping} onCreated={(g) => void bulk({ action: 'group', group: g.id }, `Added to ${g.name}`)} />
      <ImportDialog open={importing} onOpenChange={setImporting} />
    </>
  )
}
