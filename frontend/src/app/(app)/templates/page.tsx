'use client'
import { Copy, Ellipsis, FileText, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { SampleBadge, StatusBadge } from '@/components/shared/badges'
import { confirm } from '@/components/shared/confirm'
import { DataTable, type Column } from '@/components/shared/data-table'
import { FilterBar, FilterSelect, SearchInput } from '@/components/shared/filters'
import { DetailRow, EmptyState, Loaded, Notice, PageHeader } from '@/components/shared/page'
import { WhatsAppPreview } from '@/components/whatsapp/preview'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, SheetContent } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useAction } from '@/hooks/use-action'
import { api } from '@/lib/api'
import { date } from '@/lib/format'
import { CATEGORY_LABEL, languageLabel } from '@/lib/templates'
import { useTemplates } from '@/lib/queries'
import type { Template } from '@/types'

const STATUSES = ['draft', 'pending', 'approved', 'rejected', 'paused'].map((s) => ({ value: s, label: s[0]!.toUpperCase() + s.slice(1) }))
const canEdit = (t: Template) => t.status !== 'pending'

export default function Templates() {
  const router = useRouter()
  const params = useSearchParams()
  const list = useTemplates()
  const templates = list.data ?? []
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [status, setStatus] = useState('all')
  const [category, setCategory] = useState('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const { pending, run } = useAction()
  const open = templates.find((t) => t.id === openId)

  const linked = params.get('q')
  const [seen, setSeen] = useState(linked)
  if (linked !== seen) { setSeen(linked); if (linked) setQuery(linked) }
  const rows = useMemo(() => templates.filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase()) && (status === 'all' || t.status === status) && (category === 'all' || t.category === category)), [templates, query, status, category])

  const sync = () => run(() => api.post<{ count: number }>('templates/sync'), { refresh: ['templates'], success: 'Templates synced from Meta' })
  const duplicate = (t: Template) => {
    let name = `${t.name}_copy`
    for (let n = 2; templates.some((x) => x.name === name && x.language === t.language); n++) name = `${t.name}_copy_${n}`
    void run(() => api.post<Template>('templates', { ...t, name }), { refresh: ['templates'], done: (made) => router.push(`/templates/${made.id}/edit`) })
  }
  const del = async (t: Template) => {
    if (!(await confirm({ title: `Delete ${t.name}?`, description: t.source === 'meta' ? 'This removes it here only. It stays in your WhatsApp account and comes back when you sync.' : 'This cannot be undone.', confirmLabel: 'Delete', destructive: true }))) return
    await run(() => api.del(`templates/${t.id}`), { refresh: ['templates'], success: 'Template deleted', done: () => setOpenId(null) })
  }

  const columns: Column<Template>[] = [
    { key: 'name', header: 'Template', sort: (t) => t.name, cell: (t) => <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">{t.name}{t.source === 'sample' && <SampleBadge />}</span> },
    { key: 'category', header: 'Category', className: 'hidden sm:table-cell', sort: (t) => t.category, cell: (t) => CATEGORY_LABEL[t.category] },
    { key: 'language', header: 'Language', className: 'hidden lg:table-cell', cell: (t) => <span className="text-muted-foreground">{languageLabel(t.language)}</span> },
    { key: 'status', header: 'Status', sort: (t) => t.status, cell: (t) => <StatusBadge status={t.status} /> },
    { key: 'updated', header: 'Updated', className: 'hidden md:table-cell', sort: (t) => Date.parse(t.updatedAt), cell: (t) => <span className="whitespace-nowrap text-muted-foreground">{date(t.updatedAt)}</span> },
    { key: 'actions', header: '', align: 'right', cell: (t) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${t.name}`}><Ellipsis /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          {canEdit(t) && <DropdownMenuItem onSelect={() => router.push(`/templates/${t.id}/edit`)}><Pencil />Edit</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => duplicate(t)}><Copy />Duplicate</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void sync()}><RefreshCw />Refresh status</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => void del(t)}><Trash2 />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) },
  ]

  return (
    <>
      <PageHeader title="Templates" subtitle="Messages reviewed and approved by Meta">
        <Button variant="outline" loading={pending} onClick={() => void sync()}>{!pending && <RefreshCw />}Sync Templates</Button>
        <Button variant="brand" asChild><Link href="/templates/new"><Plus />Create Template</Link></Button>
      </PageHeader>
      <Card>
        <FilterBar>
          <SearchInput value={query} onChange={setQuery} placeholder="Search templates" />
          <FilterSelect label="Status" all="All statuses" value={status} onChange={setStatus} options={STATUSES} />
          <FilterSelect label="Category" all="All categories" value={category} onChange={setCategory} options={Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label }))} />
        </FilterBar>
        <div className="border-t">
          <Loaded query={list}>{() => <DataTable label="Templates" rows={rows} columns={columns} onRowClick={(t) => setOpenId(t.id)} initialSort={{ key: 'updated', desc: true }}
            empty={templates.length
              ? <EmptyState icon={FileText} title="No matching templates" action={<Button variant="outline" onClick={() => { setQuery(''); setStatus('all'); setCategory('all') }}>Clear filters</Button>} />
              : <EmptyState icon={FileText} title="No templates yet" hint="You need an approved template to start a conversation." action={<Button asChild><Link href="/templates/new">Create Template</Link></Button>} />} />}</Loaded>
        </div>
      </Card>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent title="Template details">
          {open && (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <h2 className="pr-8 font-medium break-all">{open.name}</h2>
                <div className="mt-2 mb-4 flex items-center gap-2"><StatusBadge status={open.status} />{open.source === 'sample' && <SampleBadge />}</div>
                {open.rejectionReason && <div className="mb-4"><Notice tone="danger">{open.rejectionReason}</Notice></div>}
                <WhatsAppPreview template={open} />
                <dl className="mt-4 divide-y">
                  <DetailRow label="Category">{CATEGORY_LABEL[open.category]}</DetailRow>
                  <DetailRow label="Language">{languageLabel(open.language)}</DetailRow>
                  <DetailRow label="Updated">{date(open.updatedAt)}</DetailRow>
                  <DetailRow label="Status source">{{ sample: 'Sample data', local: 'Not submitted', meta: 'Meta' }[open.source]}</DetailRow>
                </dl>
              </div>
              <div className="flex gap-2 border-t p-4">
                <Button variant="outline" className="flex-1" loading={pending} onClick={() => void sync()}>Refresh Status</Button>
                {canEdit(open) && <Button className="flex-1" asChild><Link href={`/templates/${open.id}/edit`}>Edit</Link></Button>}
              </div>
            </>
          )}
        </SheetContent>
      </Dialog>
    </>
  )
}
