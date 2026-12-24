'use client'
import { Inbox as InboxIcon } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { FilterSelect, SearchInput } from '@/components/shared/filters'
import { EmptyState, Loaded } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Avatar, Tooltip } from '@/components/ui/controls'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useDebounced } from '@/hooks/use-me'
import { chatStamp } from '@/lib/format'
import { useConversations, useTeam } from '@/lib/queries'
import { cn } from '@/lib/utils'

const PAGE = 50, MAX = 100
const plain = (s: string) => s.replace(/[*_~](\S[^*_~]*)[*_~]/g, '$1')

/** The list stays mounted while you move between chats, so search and scroll are kept. */
export default function InboxLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id?: string }>()
  const router = useRouter()
  const [q, setQ] = useState('')
  const [view, setView] = useState('all')
  const [agent, setAgent] = useState('all')
  const [size, setSize] = useState(PAGE)
  const list = useConversations({ q: useDebounced(q.trim()), unread: view === 'unread' ? '1' : '', agent, pageSize: size })
  const team = useTeam().data ?? []
  const first = list.data?.results[0]?.id
  const filtered = !!q || view !== 'all' || agent !== 'all'

  // Wide screens open the latest chat; small screens start on the list.
  useEffect(() => { if (!id && first && window.matchMedia('(min-width: 768px)').matches) router.replace(`/inbox/${first}`) }, [id, first, router])

  return (
    <div className="flex h-full bg-card">
      <section aria-label="Conversations" className={cn('flex w-full shrink-0 flex-col border-r md:w-80', id && 'hidden md:flex')}>
        <div className="grid gap-2.5 border-b p-3.5">
          <h1 className="sr-only">Inbox</h1>
          <SearchInput value={q} onChange={setQ} placeholder="Search conversations" className="sm:w-full" />
          <div className="flex items-center justify-between gap-2">
            <Tabs value={view} onValueChange={setView}><TabsList><TabsTrigger value="all" className="h-7">All</TabsTrigger><TabsTrigger value="unread" className="h-7">Unread</TabsTrigger></TabsList></Tabs>
            <FilterSelect label="Assigned agent" all="All agents" value={agent} onChange={setAgent} className="h-8 min-w-0 text-[13px]" options={[{ value: 'none', label: 'Unassigned' }, ...team.filter((t) => t.status === 'active').map((t) => ({ value: t.id, label: t.name }))]} />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Loaded query={list}>{({ results, count }) => <>
            <ul>
              {results.map((v) => {
                const c = v.contact
                const owner = team.find((t) => t.id === v.assignedTo)
                return (
                  <li key={v.id}>
                    <Link href={`/inbox/${v.id}`} aria-current={v.id === id ? 'page' : undefined} className={cn('flex gap-3 border-b px-3.5 py-3 transition-colors hover:bg-muted/60 focus-visible:-outline-offset-2', v.id === id && 'bg-muted hover:bg-muted')}>
                      <Avatar name={c.name} className="size-10 text-[13px]" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[13px] font-medium">{c.name}</span>
                          {v.lastMessageAt && <span className={cn('shrink-0 text-xs text-muted-foreground', v.unread > 0 && 'font-medium text-brand-ink')}>{chatStamp(v.lastMessageAt)}</span>}
                        </span>
                        <span className="mt-0.5 flex items-center gap-2">
                          <span className={cn('min-w-0 flex-1 truncate text-[13px] text-muted-foreground', v.unread > 0 && 'text-foreground')}>{plain(v.preview) || 'No messages yet'}</span>
                          {v.unread > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] leading-4.5 font-medium text-brand-foreground">{v.unread}<span className="sr-only"> unread</span></span>}
                          {owner && <Tooltip label={`Assigned to ${owner.name}`}><span><Avatar name={owner.name} className="size-5 text-[9px]" /></span></Tooltip>}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
            {!results.length && <EmptyState icon={InboxIcon} title={filtered ? 'No matching conversations' : 'No conversations yet'} />}
            {results.length < count && <div className="p-3 text-center">{size < MAX ? <Button variant="outline" size="sm" loading={list.isFetching} onClick={() => setSize(MAX)}>Show more</Button> : <p className="text-xs text-muted-foreground">Search to find older conversations</p>}</div>}
          </>}</Loaded>
        </div>
      </section>
      {children}
    </div>
  )
}
