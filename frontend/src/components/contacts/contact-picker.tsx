'use client'
import { Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { OptInBadge, StatusBadge } from '@/components/shared/badges'
import { DataTable, type Column } from '@/components/shared/data-table'
import { SearchInput } from '@/components/shared/filters'
import { EmptyState, Loaded } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { useDebounced } from '@/hooks/use-me'
import { num } from '@/lib/format'
import { useContacts } from '@/lib/queries'
import type { Contact } from '@/types'

const SIZE = 8
const COLUMNS: Column<Contact>[] = [
  { key: 'name', header: 'Name', sort: true, cell: (c) => <div><p className="font-medium">{c.name}</p><p className="text-xs text-muted-foreground tabular-nums">{c.phone}</p></div> },
  { key: 'optIn', header: 'Opt-in', className: 'hidden sm:table-cell', cell: (c) => (c.status === 'blocked' ? <StatusBadge status="blocked" /> : <OptInBadge value={c.optIn} />) },
]

/** Search and tick contacts. Choices are kept while searching and changing page. */
export function ContactPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState({ key: 'name', desc: false })
  const slow = useDebounced(q.trim())
  const list = useContacts({ q: slow, sort: `${sort.desc ? '-' : ''}${sort.key}`, page: page + 1, pageSize: SIZE })
  const ids = useMemo(() => new Set(selected), [selected])
  const toggle = (c: Contact) => onChange(ids.has(c.id) ? selected.filter((x) => x !== c.id) : [...selected, c.id])
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border">
      <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
        <SearchInput value={q} onChange={(v) => { setQ(v); setPage(0) }} placeholder="Search name or number" />
        <span className="ml-auto text-[13px] text-muted-foreground">{num(selected.length)} chosen</span>
        {selected.length > 0 && <Button type="button" variant="link" onClick={() => onChange([])}>Clear</Button>}
      </div>
      <Loaded query={list}>{({ results, count }) => (
        <DataTable label="Choose contacts" rows={results} columns={COLUMNS} pageSize={SIZE} onRowClick={toggle} selected={ids} onSelectedChange={(x) => onChange([...x])}
          server={{ count, page, onPage: setPage, sort, onSort: (s) => { setSort(s); setPage(0) } }}
          empty={<EmptyState icon={Users} title={slow ? 'No matching contacts' : 'No contacts yet'} className="py-8" />} />
      )}</Loaded>
    </div>
  )
}
