'use client'
import {
  createPaginatedRowModel, createSortedRowModel, rowPaginationFeature, rowSelectionFeature, rowSortingFeature, tableFeatures, useTable, type ColumnDef, type RowSelectionState, type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/controls'
import { num } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  /** The value to sort by. With `server`, `true` is enough. */
  sort?: ((row: T) => string | number) | true
  align?: 'right'
  /** Hide on narrow screens, e.g. 'hidden md:table-cell'. */
  className?: string
}
export interface Sort { key: string; desc: boolean }

interface Props<T> {
  rows: T[]
  columns: Column<T>[]
  empty: ReactNode
  onRowClick?: (row: T) => void
  selected?: Set<string>
  onSelectedChange?: (ids: Set<string>) => void
  pageSize?: number
  initialSort?: Sort
  label: string
  /** Pass this when the server sorts and pages. `rows` is then one page. */
  server?: { count: number; page: number; onPage: (page: number) => void; sort: Sort; onSort: (sort: Sort) => void }
}

const features = tableFeatures({
  rowSortingFeature, rowPaginationFeature, rowSelectionFeature,
  sortedRowModel: createSortedRowModel(), paginatedRowModel: createPaginatedRowModel(),
})
const compare = (a: unknown, b: unknown) => (typeof a === 'string' ? a.localeCompare(String(b)) : Number(a) - Number(b))

export function DataTable<T extends { id: string }>({ rows, columns, empty, onRowClick, selected, onSelectedChange, pageSize = 12, initialSort, label, server }: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSort ? [{ id: initialSort.key, desc: initialSort.desc }] : [])
  const [page, setPage] = useState(0)
  const by = new Map(columns.map((c) => [c.key, c]))

  const defs = useMemo(() => columns.map((c): ColumnDef<typeof features, T> => ({
    id: c.key,
    accessorFn: (row) => (typeof c.sort === 'function' ? c.sort(row) : ''),
    header: c.header,
    cell: ({ row }) => c.cell(row.original),
    enableSorting: !!c.sort,
    sortFn: (a, b, id) => compare(a.getValue(id), b.getValue(id)),
  })), [columns])

  const pagination = { pageIndex: server ? server.page : page, pageSize }
  const rowSelection = useMemo<RowSelectionState>(() => Object.fromEntries([...(selected ?? [])].map((id) => [id, true])), [selected])
  const table = useTable({
    features, columns: defs, data: rows,
    getRowId: (row) => row.id,
    state: { sorting: server ? [{ id: server.sort.key, desc: server.sort.desc }] : sorting, pagination, rowSelection },
    onSortingChange: (u) => {
      const next = typeof u === 'function' ? u(server ? [{ id: server.sort.key, desc: server.sort.desc }] : sorting) : u
      if (server) { if (next[0]) server.onSort({ key: next[0].id, desc: next[0].desc }) } else { setSorting(next); setPage(0) }
    },
    onPaginationChange: (u) => { const next = typeof u === 'function' ? u(pagination) : u; if (server) server.onPage(next.pageIndex); else setPage(next.pageIndex) },
    onRowSelectionChange: (u) => { const next = typeof u === 'function' ? u(rowSelection) : u; onSelectedChange?.(new Set(Object.keys(next).filter((k) => next[k]))) },
    enableSortingRemoval: false, sortDescFirst: false, autoResetPageIndex: false,
    manualSorting: !!server, manualPagination: !!server, rowCount: server?.count,
  })

  const count = server ? server.count : rows.length
  const pages = Math.max(1, Math.ceil(count / pageSize))
  // Deleting or filtering can leave the current page empty.
  useEffect(() => { if (pagination.pageIndex >= pages) table.setPageIndex(pages - 1) }, [pagination.pageIndex, pages, table])
  if (!count) return <>{empty}</>

  const selectable = selected && onSelectedChange
  const visible = table.getRowModel().rows
  const picked = visible.filter((r) => rowSelection[r.id]).length
  const from = pagination.pageIndex * pageSize

  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full text-[13px]" aria-label={label}>
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id} className="border-b text-left text-xs text-muted-foreground">
                {selectable && (
                  <th className="w-10 py-2.5 pl-5">
                    <Checkbox aria-label="Select page" checked={visible.length > 0 && picked === visible.length ? true : picked ? 'indeterminate' : false} onCheckedChange={(v) => table.toggleAllPageRowsSelected(v === true)} />
                  </th>
                )}
                {group.headers.map((h) => {
                  const c = by.get(h.column.id)!
                  const dir = c.sort ? h.column.getIsSorted() : false
                  return (
                    <th key={h.id} aria-sort={dir ? (dir === 'desc' ? 'descending' : 'ascending') : undefined} className={cn('px-3 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5', c.align === 'right' && 'text-right', c.className)}>
                      {c.sort ? (
                        <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={h.column.getToggleSortingHandler()}>
                          <table.FlexRender header={h} />{dir === 'desc' ? <ArrowDown className="size-3" /> : dir ? <ArrowUp className="size-3" /> : null}
                        </button>
                      ) : c.header ? <table.FlexRender header={h} /> : <span className="sr-only">Actions</span>}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr
                key={row.id}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={(e) => { if (!(e.target as HTMLElement).closest('button,a,[role=menuitem],[role=switch]')) onRowClick?.(row.original) }}
                onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick?.(row.original) }}
                className={cn('border-b transition-colors last:border-0 hover:bg-muted/50 focus-visible:-outline-offset-2', onRowClick && 'cursor-pointer', rowSelection[row.id] && 'bg-muted/60')}
              >
                {selectable && <td className="w-10 py-2.5 pl-5"><Checkbox aria-label="Select row" checked={!!rowSelection[row.id]} onCheckedChange={(v) => row.toggleSelected(v === true)} /></td>}
                {row.getAllCells().map((cell) => {
                  const c = by.get(cell.column.id)!
                  return <td key={cell.id} className={cn('px-3 py-2.5 first:pl-5 last:pr-5', c.align === 'right' && 'text-right tabular-nums', c.className)}><table.FlexRender cell={cell} /></td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {count > pageSize && (
        <div className="flex items-center justify-between border-t px-5 py-2.5 text-[13px] text-muted-foreground">
          <span className="tabular-nums">{num(from + 1)}–{num(Math.min(from + pageSize, count))} of {num(count)}</span>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="Previous page" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Next page" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight /></Button>
          </div>
        </div>
      )}
    </>
  )
}
