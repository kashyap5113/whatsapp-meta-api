'use client'
import { Command } from 'cmdk'
import { FileText, Megaphone, Search, User } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Dialog as D } from 'radix-ui'
import { useEffect, useState } from 'react'
import { useCan, useDebounced } from '@/hooks/use-me'
import { useCampaigns, useContacts, useTemplates } from '@/lib/queries'
import { NAV } from './nav'

const itemClass = 'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] data-[selected=true]:bg-muted [&_svg]:size-4 [&_svg]:text-subtle'
const groupClass = '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground'

export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    // Browser autofill sends key events without a key.
    const onKey = (e: KeyboardEvent) => { if (e.key?.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); setOpen((o) => !o) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Search" className="flex size-9 items-center justify-center gap-2 rounded-md text-[13px] text-muted-foreground transition-colors hover:bg-muted md:w-60 md:justify-start md:border md:border-input md:bg-card md:px-3">
        <Search className="size-4 text-subtle" /><span className="hidden md:inline">Search</span>
        <kbd className="ml-auto hidden font-sans text-xs text-subtle md:inline">Ctrl K</kbd>
      </button>
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-[#0d1016]/45 animate-in fade-in-0" />
          <D.Content aria-describedby={undefined} className="fixed top-[14vh] left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-xl border bg-popover shadow-2xl outline-none animate-in fade-in-0">
            <D.Title className="sr-only">Search</D.Title>
            <Results close={() => setOpen(false)} />
          </D.Content>
        </D.Portal>
      </D.Root>
    </>
  )
}

function Results({ close }: { close: () => void }) {
  const [query, setQuery] = useState('')
  const router = useRouter()
  const can = useCan()
  const q = query.trim().toLowerCase()
  const slow = useDebounced(q)
  const found = useContacts({ q: slow, pageSize: 5 }, can('contacts') && slow.length > 0)
  const templates = useTemplates(can('templates')).data ?? []
  const campaigns = useCampaigns(can('campaigns')).data ?? []
  const match = (s: string) => s.toLowerCase().includes(q)
  const go = (to: string) => { close(); router.push(to) }
  const pages = NAV.flatMap((g) => g.items).filter((i) => match(i.label) && (!i.need || can(i.need)))
  const people = q && slow ? (found.data?.results ?? []) : []
  const temps = q ? templates.filter((t) => match(t.name)).slice(0, 4) : []
  const camps = q ? campaigns.filter((c) => match(c.name)).slice(0, 4) : []
  return (
    <Command shouldFilter={false} label="Search">
      <div className="flex items-center gap-2.5 border-b px-4">
        <Search className="size-4 text-subtle" />
        <Command.Input value={query} onValueChange={setQuery} placeholder="Search contacts, campaigns, templates" className="h-12 flex-1 bg-transparent text-sm outline-none" />
      </div>
      <Command.List className="max-h-80 overflow-y-auto p-1.5">
        <Command.Empty className="py-10 text-center text-[13px] text-muted-foreground">{found.isFetching || q !== slow ? 'Searching' : `No results for “${query}”`}</Command.Empty>
        {people.length > 0 && <Command.Group heading="Contacts" className={groupClass}>{people.map((c) => <Command.Item key={c.id} value={c.id} onSelect={() => go(`/contacts?q=${encodeURIComponent(c.phone)}`)} className={itemClass}><User />{c.name}<span className="ml-auto text-xs text-muted-foreground">{c.phone}</span></Command.Item>)}</Command.Group>}
        {camps.length > 0 && <Command.Group heading="Campaigns" className={groupClass}>{camps.map((c) => <Command.Item key={c.id} value={c.id} onSelect={() => go(`/campaigns/${c.id}`)} className={itemClass}><Megaphone />{c.name}</Command.Item>)}</Command.Group>}
        {temps.length > 0 && <Command.Group heading="Templates" className={groupClass}>{temps.map((t) => <Command.Item key={t.id} value={t.id} onSelect={() => go(`/templates?q=${encodeURIComponent(t.name)}`)} className={itemClass}><FileText />{t.name}</Command.Item>)}</Command.Group>}
        {pages.length > 0 && <Command.Group heading="Pages" className={groupClass}>{pages.map(({ to, label, icon: Icon }) => <Command.Item key={to} value={to} onSelect={() => go(to)} className={itemClass}><Icon />{label}</Command.Item>)}</Command.Group>}
      </Command.List>
    </Command>
  )
}
