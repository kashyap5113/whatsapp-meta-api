'use client'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, MessageSquare, PanelRight } from 'lucide-react'
import { motion } from 'motion/react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { Fragment, useEffect, useLayoutEffect, useRef } from 'react'
import { Composer } from '@/components/inbox/composer'
import { ContactPanel } from '@/components/inbox/contact-panel'
import { MessageBubble } from '@/components/inbox/message-bubble'
import { EmptyState, ErrorState } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/card'
import { Avatar } from '@/components/ui/controls'
import { Dialog, DialogTrigger, SheetContent } from '@/components/ui/dialog'
import { api } from '@/lib/api'
import { dayLabel } from '@/lib/format'
import { useConversation, type MessagePage } from '@/lib/queries'

function Messages({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null)
  const fromBottom = useRef(0)
  const opened = useRef(Date.now())
  const { data, error, refetch, hasNextPage, isFetchingNextPage, fetchNextPage } = useInfiniteQuery({
    queryKey: ['messages', id],
    queryFn: ({ pageParam }) => api.get<MessagePage>(`conversations/${id}/messages`, { before: pageParam }),
    initialPageParam: '',
    getNextPageParam: (last) => (last.hasMore ? last.results[0]!.id : undefined),
  })
  const list = data ? [...data.pages].reverse().flatMap((p) => p.results) : []
  const newest = list.at(-1)?.id, oldest = list[0]?.id

  // New messages scroll into view, unless you are reading older ones.
  useLayoutEffect(() => { const b = box.current; if (b && (fromBottom.current < 160 || list.at(-1)?.direction === 'out')) b.scrollTop = b.scrollHeight }, [newest]) // eslint-disable-line react-hooks/exhaustive-deps
  // Loading older messages keeps your place.
  useLayoutEffect(() => { const b = box.current; if (b && fromBottom.current >= 160) b.scrollTop = b.scrollHeight - b.clientHeight - fromBottom.current }, [oldest])

  return (
    <div ref={box} onScroll={(e) => { const b = e.currentTarget; fromBottom.current = b.scrollHeight - b.scrollTop - b.clientHeight }} className="min-h-0 flex-1 overflow-y-auto bg-chat-bg px-4 py-4 md:px-8" role="log" aria-label="Messages">
      {hasNextPage && <div className="mb-3 text-center"><Button variant="outline" size="sm" loading={isFetchingNextPage} onClick={() => { const b = box.current!; fromBottom.current = Math.max(160, b.scrollHeight - b.scrollTop - b.clientHeight); void fetchNextPage() }}>Earlier messages</Button></div>}
      {list.map((m, i) => {
        const day = dayLabel(m.createdAt), prev = list[i - 1]
        return (
          <Fragment key={m.id}>
            {(!prev || dayLabel(prev.createdAt) !== day) && <p className="my-3 text-center"><span className="rounded-md bg-chat-in px-2.5 py-1 text-xs text-chat-meta shadow-sm">{day}</span></p>}
            <motion.div initial={Date.parse(m.createdAt) > opened.current ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} className={prev?.direction === m.direction ? 'mt-1' : 'mt-3'}><MessageBubble message={m} /></motion.div>
          </Fragment>
        )
      })}
      {data && !list.length && <EmptyState icon={MessageSquare} title="No messages yet" hint="Start with a template." />}
      {!data && (error ? <ErrorState message={error.message} onRetry={() => void refetch()} /> : <div className="grid gap-3" aria-busy="true"><Skeleton className="h-12 w-56" /><Skeleton className="h-12 w-64 justify-self-end" /><Skeleton className="h-12 w-48" /></div>)}
    </div>
  )
}

export default function Chat() {
  const { id } = useParams<{ id: string }>()
  const client = useQueryClient()
  const { data: v, error, refetch } = useConversation(id)
  const unread = v?.unread ?? 0
  useEffect(() => {
    if (!unread) return
    // Reading only counts while the chat is on screen.
    const read = () => { if (document.visibilityState === 'visible') void api.post(`conversations/${id}/read`).then(() => client.invalidateQueries({ queryKey: ['conversations'] })).catch(() => {}) }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [id, unread, client])

  if (!v) return <div className="flex flex-1 items-center justify-center">{error && <ErrorState title="This conversation could not load" message={error.message} onRetry={() => void refetch()} />}</div>
  const c = v.contact
  return (
    <>
      <section aria-label={`Chat with ${c.name}`} className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b px-3.5">
          <Button variant="ghost" size="icon" className="md:hidden" asChild><Link href="/inbox" aria-label="Back to conversations"><ArrowLeft /></Link></Button>
          <Avatar name={c.name} />
          <div className="min-w-0"><h2 className="truncate text-sm font-medium">{c.name}</h2><p className="text-xs text-muted-foreground">{c.phone}</p></div>
          <Dialog>
            <DialogTrigger asChild><Button variant="ghost" size="icon" className="ml-auto xl:hidden" aria-label="Contact details"><PanelRight /></Button></DialogTrigger>
            <SheetContent title="Contact details" className="w-80"><ContactPanel contact={c} conversation={v} /></SheetContent>
          </Dialog>
        </header>
        <Messages key={id} id={id} />
        <Composer key={`c${id}`} conversationId={id} firstName={c.name.split(' ')[0]!} windowOpen={v.windowOpen} isNew={v.messageCount === 0} blocked={c.status === 'blocked'} />
      </section>
      <aside aria-label="Contact details" className="hidden w-72 shrink-0 border-l xl:block"><ContactPanel key={c.id} contact={c} conversation={v} /></aside>
    </>
  )
}
